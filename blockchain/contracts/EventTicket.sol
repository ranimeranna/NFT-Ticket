// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

contract EventTicket is ERC721, ReentrancyGuard {
    struct TicketEvent {
        string name;
        address organizer;
        uint256 price;       // en wei, c'est aussi le prix de revente maximum
        uint256 maxTickets;
        uint256 sold;
        uint256 date;        // timestamp unix
    }

    uint256 public nextEventId;
    uint256 public nextTokenId;

    mapping(uint256 => TicketEvent) public ticketEvents;
    mapping(uint256 => uint256) public eventOfToken;   // tokenId => eventId
    mapping(uint256 => uint256) public resalePrice;    // 0 = pas en vente
    mapping(uint256 => bool) public used;              // déjà scanné à l'entrée

    // true uniquement pendant que le contrat déplace lui-même un billet (revente)
    bool private _marketTransfer;

    event EventCreated(uint256 indexed eventId, address indexed organizer, string eventName, uint256 price, uint256 maxTickets, uint256 date);
    event TicketPurchased(uint256 indexed eventId, uint256 indexed tokenId, address indexed buyer);
    event TicketListed(uint256 indexed tokenId, uint256 price);
    event ListingCancelled(uint256 indexed tokenId);
    event TicketResold(uint256 indexed tokenId, address indexed from, address indexed to, uint256 price);
    event TicketUsed(uint256 indexed tokenId);

    constructor() ERC721("Event Ticket", "TCKT") {}

    // ---------- 1. Création d'événement ----------
    function createEvent(
        string calldata eventName,
        uint256 price,
        uint256 maxTickets,
        uint256 date
    ) external returns (uint256 eventId) {
        require(bytes(eventName).length > 0, "Name required");
        _checkName(eventName);
        require(maxTickets > 0, "Need at least 1 ticket");
        require(date > block.timestamp, "Date must be in the future");

        eventId = nextEventId++;
        TicketEvent storage ev = ticketEvents[eventId];
        ev.name = eventName;
        ev.organizer = msg.sender;
        ev.price = price;
        ev.maxTickets = maxTickets;
        ev.date = date;

        emit EventCreated(eventId, msg.sender, eventName, price, maxTickets, date);
    }

    // Refuse les guillemets, antislash et caractères de contrôle (protège le JSON du tokenURI)
    function _checkName(string calldata eventName) private pure {
        bytes calldata b = bytes(eventName);
        for (uint256 i = 0; i < b.length; i++) {
            uint8 c = uint8(b[i]);
            require(c >= 0x20 && c != 0x22 && c != 0x5C, "Invalid character in name");
        }
    }

    // ---------- 2. Achat primaire (mint) ----------
    function buyTicket(uint256 eventId) external payable nonReentrant returns (uint256 tokenId) {
        TicketEvent storage ev = ticketEvents[eventId];
        require(ev.organizer != address(0), "Event not found");
        require(block.timestamp < ev.date, "Event is over");
        require(ev.sold < ev.maxTickets, "Sold out");
        require(msg.value == ev.price, "Wrong price");

        ev.sold++;
        tokenId = nextTokenId++;
        eventOfToken[tokenId] = eventId;
        _safeMint(msg.sender, tokenId);

        (bool ok, ) = ev.organizer.call{value: msg.value}("");
        require(ok, "Payment failed");
        emit TicketPurchased(eventId, tokenId, msg.sender);
    }

    // ---------- 3. Revente plafonnée ----------
    function listForResale(uint256 tokenId, uint256 price) external {
        require(ownerOf(tokenId) == msg.sender, "Not the owner");
        TicketEvent storage ev = ticketEvents[eventOfToken[tokenId]];
        require(block.timestamp < ev.date, "Event is over");
        require(!used[tokenId], "Ticket already used");
        require(price > 0 && price <= ev.price, "Price above original price");

        resalePrice[tokenId] = price;
        emit TicketListed(tokenId, price);
    }

    function cancelListing(uint256 tokenId) external {
        require(ownerOf(tokenId) == msg.sender, "Not the owner");
        delete resalePrice[tokenId];
        emit ListingCancelled(tokenId);
    }

    function buyResale(uint256 tokenId) external payable nonReentrant {
        uint256 price = resalePrice[tokenId];
        require(price > 0, "Not for sale");
        require(msg.value == price, "Wrong price");
        require(block.timestamp < ticketEvents[eventOfToken[tokenId]].date, "Event is over");

        address seller = ownerOf(tokenId);
        require(seller != msg.sender, "Cannot buy your own ticket");

        _marketTransfer = true;
        _transfer(seller, msg.sender, tokenId);   // passe par _update (ci-dessous)
        _marketTransfer = false;

        (bool ok, ) = seller.call{value: price}("");
        require(ok, "Payment failed");
        emit TicketResold(tokenId, seller, msg.sender, price);
    }

    // Règle centrale : seuls le mint, le burn et les transferts via le marketplace sont permis
    function _update(address to, uint256 tokenId, address auth)
        internal
        override
        returns (address)
    {
        address from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0)) {
            require(_marketTransfer, "Direct transfers disabled: use the marketplace");
        }
        delete resalePrice[tokenId];   // tout changement de propriétaire annule l'annonce
        return super._update(to, tokenId, auth);
    }

    // ---------- 4. Entrée ----------
    function checkIn(uint256 tokenId) external {
        _requireOwned(tokenId);
        require(ticketEvents[eventOfToken[tokenId]].organizer == msg.sender, "Not organizer");
        require(!used[tokenId], "Already used");
        used[tokenId] = true;
        delete resalePrice[tokenId];
        emit TicketUsed(tokenId);
    }

    // ---------- 5. Métadonnées JSON (construites on-chain) ----------
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        bytes memory json = bytes(
            string.concat(_jsonIdentity(tokenId), _jsonAttributes(tokenId))
        );
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    // Première moitié du JSON : nom et description
    function _jsonIdentity(uint256 tokenId) private view returns (string memory) {
        string memory eventName = ticketEvents[eventOfToken[tokenId]].name;
        return string.concat(
            '{"name":"', eventName, ' - Ticket #', Strings.toString(tokenId), '",',
            '"description":"Entry ticket for ', eventName, '",'
        );
    }

    // Seconde moitié du JSON : attributs
    function _jsonAttributes(uint256 tokenId) private view returns (string memory) {
        uint256 eventId = eventOfToken[tokenId];
        TicketEvent storage ev = ticketEvents[eventId];
        string memory usedStr = used[tokenId] ? "Yes" : "No";

        string memory first = string.concat(
            '"attributes":[{"trait_type":"Event ID","value":', Strings.toString(eventId),
            '},{"trait_type":"Original price (wei)","value":"', Strings.toString(ev.price), '"},'
        );
        string memory second = string.concat(
            '{"trait_type":"Event date","display_type":"date","value":', Strings.toString(ev.date),
            '},{"trait_type":"Used","value":"', usedStr, '"}]}'
        );
        return string.concat(first, second);
    }

    // ---------- Fonctions de lecture pour le front-end ----------
    function ticketsOf(address holder) external view returns (uint256[] memory) {
        uint256 count = balanceOf(holder);
        uint256[] memory ids = new uint256[](count);
        uint256 j;
        for (uint256 i = 0; i < nextTokenId && j < count; i++) {
            if (_ownerOf(i) == holder) ids[j++] = i;
        }
        return ids;
    }

    function listedTickets() external view returns (uint256[] memory) {
        uint256 count;
        for (uint256 i = 0; i < nextTokenId; i++) if (resalePrice[i] > 0) count++;
        uint256[] memory ids = new uint256[](count);
        uint256 j;
        for (uint256 i = 0; i < nextTokenId; i++) if (resalePrice[i] > 0) ids[j++] = i;
        return ids;
    }
}