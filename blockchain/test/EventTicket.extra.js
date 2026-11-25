const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("EventTicket (extra coverage)", () => {
  async function deployFixture() {
    const [organizer, alice, bob, carol] = await ethers.getSigners();
    const ticket = await ethers.deployContract("EventTicket");
    const price = ethers.parseEther("0.1");
    const date = (await time.latest()) + 7 * 24 * 3600;
    await ticket.connect(organizer).createEvent("Concert", price, 2, date);
    return { ticket, organizer, alice, bob, carol, price, date };
  }

  describe("createEvent", () => {
    it("stores the event and emits EventCreated", async () => {
      const { ticket, organizer, price, date } = await loadFixture(deployFixture);
      const ev = await ticket.ticketEvents(0);
      expect(ev.name).to.equal("Concert");
      expect(ev.organizer).to.equal(organizer.address);
      expect(ev.price).to.equal(price);
      expect(ev.maxTickets).to.equal(2n);
      expect(ev.sold).to.equal(0n);
      expect(await ticket.nextEventId()).to.equal(1n);
      await expect(ticket.createEvent("Show", price, 5, date))
        .to.emit(ticket, "EventCreated")
        .withArgs(1, organizer.address, "Show", price, 5, date);
    });

    it("rejects empty names, zero capacity and past dates", async () => {
      const { ticket, price, date } = await loadFixture(deployFixture);
      await expect(ticket.createEvent("", price, 1, date)).to.be.revertedWith("Name required");
      await expect(ticket.createEvent("X", price, 0, date)).to.be.revertedWith("Need at least 1 ticket");
      await expect(ticket.createEvent("X", price, 1, (await time.latest()) - 1))
        .to.be.revertedWith("Date must be in the future");
    });

    it("rejects quotes, backslashes and control characters in names", async () => {
      const { ticket, price, date } = await loadFixture(deployFixture);
      for (const name of ['Bad"Name', "Bad\\Name", "Bad\nName"]) {
        await expect(ticket.createEvent(name, price, 1, date)).to.be.revertedWith("Invalid character in name");
      }
    });
  });

  describe("buyTicket", () => {
    it("increments sold, token ids and maps token to event", async () => {
      const { ticket, alice, bob, price } = await loadFixture(deployFixture);
      await expect(ticket.connect(alice).buyTicket(0, { value: price }))
        .to.emit(ticket, "TicketPurchased").withArgs(0, 0, alice.address);
      await ticket.connect(bob).buyTicket(0, { value: price });
      expect((await ticket.ticketEvents(0)).sold).to.equal(2n);
      expect(await ticket.nextTokenId()).to.equal(2n);
      expect(await ticket.eventOfToken(1)).to.equal(0n);
      expect(await ticket.ownerOf(1)).to.equal(bob.address);
    });

    it("rejects unknown events and events that already happened", async () => {
      const { ticket, alice, price, date } = await loadFixture(deployFixture);
      await expect(ticket.connect(alice).buyTicket(99, { value: price })).to.be.revertedWith("Event not found");
      await time.increaseTo(date);
      await expect(ticket.connect(alice).buyTicket(0, { value: price })).to.be.revertedWith("Event is over");
    });
  });

  describe("resale", () => {
    it("only the owner can list or cancel a listing", async () => {
      const { ticket, alice, bob, price } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      await expect(ticket.connect(bob).listForResale(0, price)).to.be.revertedWith("Not the owner");
      await ticket.connect(alice).listForResale(0, price);
      await expect(ticket.connect(bob).cancelListing(0)).to.be.revertedWith("Not the owner");
    });

    it("rejects a zero resale price and listing after the event", async () => {
      const { ticket, alice, price, date } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      await expect(ticket.connect(alice).listForResale(0, 0)).to.be.revertedWith("Price above original price");
      await time.increaseTo(date);
      await expect(ticket.connect(alice).listForResale(0, price)).to.be.revertedWith("Event is over");
    });

    it("rejects wrong payment and self-purchase on resale", async () => {
      const { ticket, alice, bob, price } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      await ticket.connect(alice).listForResale(0, price / 2n);
      await expect(ticket.connect(bob).buyResale(0, { value: price })).to.be.revertedWith("Wrong price");
      await expect(ticket.connect(alice).buyResale(0, { value: price / 2n }))
        .to.be.revertedWith("Cannot buy your own ticket");
    });

    it("emits TicketResold and lets the new owner relist", async () => {
      const { ticket, alice, bob, price } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      await ticket.connect(alice).listForResale(0, price);
      await expect(ticket.connect(bob).buyResale(0, { value: price }))
        .to.emit(ticket, "TicketResold").withArgs(0, alice.address, bob.address, price);
      await ticket.connect(bob).listForResale(0, price / 4n);
      expect(await ticket.resalePrice(0)).to.equal(price / 4n);
    });
  });

  describe("check-in", () => {
    it("emits TicketUsed, clears listing and blocks later listing", async () => {
      const { ticket, organizer, alice, price } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      await ticket.connect(alice).listForResale(0, price);
      await expect(ticket.connect(organizer).checkIn(0)).to.emit(ticket, "TicketUsed").withArgs(0);
      expect(await ticket.used(0)).to.equal(true);
      expect(await ticket.resalePrice(0)).to.equal(0n);
      await expect(ticket.connect(alice).listForResale(0, price)).to.be.revertedWith("Ticket already used");
    });

    it("reverts for tickets that do not exist", async () => {
      const { ticket, organizer } = await loadFixture(deployFixture);
      await expect(ticket.connect(organizer).checkIn(42)).to.be.reverted;
    });
  });

  describe("views", () => {
    it("ticketsOf returns only the holder's tokens, following resales", async () => {
      const { ticket, alice, bob, price } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      await ticket.connect(bob).buyTicket(0, { value: price });
      expect(await ticket.ticketsOf(alice.address)).to.deep.equal([0n]);
      await ticket.connect(alice).listForResale(0, price);
      await ticket.connect(bob).buyResale(0, { value: price });
      expect(await ticket.ticketsOf(alice.address)).to.deep.equal([]);
      expect(await ticket.ticketsOf(bob.address)).to.deep.equal([0n, 1n]);
    });

    it("tokenURI reflects used state and reverts for unknown tokens", async () => {
      const { ticket, organizer, alice, price } = await loadFixture(deployFixture);
      await ticket.connect(alice).buyTicket(0, { value: price });
      const parse = async () =>
        JSON.parse(Buffer.from((await ticket.tokenURI(0)).split(",")[1], "base64").toString());
      let json = await parse();
      expect(json.name).to.equal("Concert - Ticket #0");
      expect(json.attributes.find((a) => a.trait_type === "Used").value).to.equal("No");
      await ticket.connect(organizer).checkIn(0);
      json = await parse();
      expect(json.attributes.find((a) => a.trait_type === "Used").value).to.equal("Yes");
      await expect(ticket.tokenURI(5)).to.be.reverted;
    });
  });
});
