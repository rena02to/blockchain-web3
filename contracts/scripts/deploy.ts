import { network } from "hardhat";
import { getAddress, isAddress, zeroAddress } from "viem";

const { viem, networkName } = await network.create();
const publicClient = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
const [deployer] = await viem.getWalletClients();

const configuredAdmin = process.env.BLOCK_TRADE_ADMIN;
if (chainId !== 31337 && !configuredAdmin) {
  throw new Error("Defina BLOCK_TRADE_ADMIN com a carteira responsável pelas disputas.");
}
const admin = configuredAdmin ?? deployer.account.address;
if (!isAddress(admin) || getAddress(admin) === zeroAddress) {
  throw new Error("BLOCK_TRADE_ADMIN deve ser um endereço Ethereum válido e diferente de zero.");
}

const marketplace = await viem.deployContract("BlockTradeMarketplace", [getAddress(admin)]);
console.log(JSON.stringify({
  network: networkName,
  chainId,
  contract: marketplace.address,
  administrator: await marketplace.read.owner(),
}, null, 2));
