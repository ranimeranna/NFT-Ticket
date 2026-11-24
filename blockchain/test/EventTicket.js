const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("EventTicket", () => {
  async function deployFixture() {
    const [organizer, alice, bob] = await ethers.getSigners();
    const ticket = await ethers.deployContract("EventTicket");
    const price = ethers.parseEther("0.1");
    const date = (await time.latest()) + 7 * 24 * 3600;
    await ticket.connect(organizer).createEvent("Concert", price, 2, date);
    return { ticket, organizer, alice, bob, price };
  }

  it("mints an NFT to the buyer and pays the organizer", async () => {
    const { ticket, organizer, alice, price } = await loadFixture(deployFixture);
    await expect(ticket.connect(alice).buyTicket(0, { value: price }))
      .to.changeEtherBalances([alice, organizer], [-price, price]);
    expect(await ticket.ownerOf(0)).to.equal(alice.address);
  });

  it("rejects wrong price and sold-out events", async () => {
    const { ticket, organizer, alice, bob, price } = await loadFixture(deployFixture);
    await expect(ticket.connect(alice).buyTicket(0, { value: 1 })).to.be.revertedWith("Wrong price");
    await ticket.connect(alice).buyTicket(0, { value: price });
    await ticket.connect(bob).buyTicket(0, { value: price });
    await expect(ticket.connect(organizer).buyTicket(0, { value: price })).to.be.revertedWith("Sold out");
  });

  it("blocks direct transfers", async () => {
    const { ticket, alice, bob, price } = await loadFixture(deployFixture);
    await ticket.connect(alice).buyTicket(0, { value: price });
    await expect(ticket.connect(alice).transferFrom(alice.address, bob.address, 0))
      .to.be.revertedWith("Direct transfers disabled: use the marketplace");
  });

  it("refuses a resale price above the original", async () => {
    const { ticket, alice, price } = await loadFixture(deployFixture);
    await ticket.connect(alice).buyTicket(0, { value: price });
    await expect(ticket.connect(alice).listForResale(0, price + 1n))
      .to.be.revertedWith("Price above original price");
  });

  it("allows resale at or below original price", async () => {
    const { ticket, alice, bob, price } = await loadFixture(deployFixture);
    await ticket.connect(alice).buyTicket(0, { value: price });
    await ticket.connect(alice).listForResale(0, price / 2n);
    expect(await ticket.listedTickets()).to.deep.equal([0n]);

    await expect(ticket.connect(bob).buyResale(0, { value: price / 2n }))
      .to.changeEtherBalances([bob, alice], [-(price / 2n), price / 2n]);

    expect(await ticket.ownerOf(0)).to.equal(bob.address);
    expect(await ticket.resalePrice(0)).to.equal(0n);
    expect(await ticket.listedTickets()).to.deep.equal([]);
    await expect(ticket.connect(alice).buyResale(0, { value: price / 2n }))
      .to.be.revertedWith("Not for sale");
  });

  it("cancels a listing without transferring the ticket", async () => {
    const { ticket, alice, price } = await loadFixture(deployFixture);
    await ticket.connect(alice).buyTicket(0, { value: price });
    await ticket.connect(alice).listForResale(0, price);
    await ticket.connect(alice).cancelListing(0);

    expect(await ticket.ownerOf(0)).to.equal(alice.address);
    expect(await ticket.resalePrice(0)).to.equal(0n);
    expect(await ticket.listedTickets()).to.deep.equal([]);
  });

  it("returns valid JSON metadata", async () => {
    const { ticket, alice, price } = await loadFixture(deployFixture);
    await ticket.connect(alice).buyTicket(0, { value: price });
    const uri = await ticket.tokenURI(0);
    const json = JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString());
    expect(json.name).to.contain("Concert");
  });

  it("only the organizer can check in, once", async () => {
    const { ticket, organizer, alice, price } = await loadFixture(deployFixture);
    await ticket.connect(alice).buyTicket(0, { value: price });
    await expect(ticket.connect(alice).checkIn(0)).to.be.revertedWith("Not organizer");
    await ticket.connect(organizer).checkIn(0);
    await expect(ticket.connect(organizer).checkIn(0)).to.be.revertedWith("Already used");
  });
});