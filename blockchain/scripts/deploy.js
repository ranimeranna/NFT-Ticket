const fs = require("fs");
const path = require("path");
const { ethers, artifacts } = require("hardhat");

async function main() {
  const ticket = await ethers.deployContract("EventTicket");
  await ticket.waitForDeployment();
  const address = await ticket.getAddress();
  console.log("EventTicket deployed at", address);

  // Copie l'adresse + l'ABI dans le front-end
  const artifact = await artifacts.readArtifact("EventTicket");
  const out = path.join(__dirname, "../../frontend/src/contracts/EventTicket.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ address, abi: artifact.abi }, null, 2));
  console.log("ABI + address written to", out);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });