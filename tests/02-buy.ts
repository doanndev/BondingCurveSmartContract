import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BondingCurve } from "../target/types/bonding_curve";
import { SystemProgram } from '@solana/web3.js';
import { loadTestData, saveTestData } from './00-setup';
import assert from 'assert';

describe('Bonding Curve - Buy Tokens', () => {
  // Load test data from previous steps
  const testData = loadTestData();
  if (!testData) {
    throw new Error('Test data not found. Run setup first.');
  }
  
  // Sử dụng buyer làm wallet cho provider
  if (!testData.buyer) {
    throw new Error('Buyer keypair not found. Run setup first.');
  }
  
  // Configure the client to use the local cluster
  const connection = new anchor.web3.Connection("http://localhost:8899", "confirmed");
  const wallet = new anchor.Wallet(testData.buyer);
  const provider = new anchor.AnchorProvider(
    connection,
    wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);
  
  // Khởi tạo chương trình
  const program = anchor.workspace.bondingCurve as Program<BondingCurve>;
  
  it('Buy tokens from the bonding curve', async () => {
    if (!testData) {
      throw new Error('Test data not found. Run setup and initialize first.');
    }
    
    const { buyer, pool, poolSolVault } = testData;
    
    // Lấy số dư ban đầu của buyer và pool
    const initialBuyerBalance = await provider.connection.getBalance(buyer.publicKey);
    const initialVaultBalance = await provider.connection.getBalance(poolSolVault.publicKey);
    
    console.log('Initial buyer SOL balance:', initialBuyerBalance / anchor.web3.LAMPORTS_PER_SOL);
    console.log('Initial vault SOL balance:', initialVaultBalance / anchor.web3.LAMPORTS_PER_SOL);
    
    // Số SOL muốn dùng để mua token
    const solAmount = new anchor.BN(1 * anchor.web3.LAMPORTS_PER_SOL); // 1 SOL
    
    // Lấy thông tin pool trước khi mua
    const poolBefore = await program.account.pool.fetch(pool.publicKey);
    console.log('Pool state before buy:');
    console.log('- Virtual Tokens:', poolBefore.virtualTokens.toString());
    console.log('- Virtual SOL:', poolBefore.virtualSol.toString());
    
    // Gọi instruction buy
    const tx = await program.methods
      .buy(solAmount)
      .accounts({
        buyer: buyer.publicKey,
        pool: pool.publicKey,
        poolSolVault: poolSolVault.publicKey,
        systemProgram: SystemProgram.programId,
      } as any) // Sử dụng `as any` để tránh kiểm tra kiểu
      .signers([buyer])
      .rpc();
    
    console.log('Buy transaction:', tx);
    
    // Lấy số dư sau khi mua
    const finalBuyerBalance = await provider.connection.getBalance(buyer.publicKey);
    const finalVaultBalance = await provider.connection.getBalance(poolSolVault.publicKey);
    
    console.log('Final buyer SOL balance:', finalBuyerBalance / anchor.web3.LAMPORTS_PER_SOL);
    console.log('Final vault SOL balance:', finalVaultBalance / anchor.web3.LAMPORTS_PER_SOL);
    
    // Lấy thông tin pool sau khi mua
    const poolAfter = await program.account.pool.fetch(pool.publicKey);
    console.log('Pool state after buy:');
    console.log('- Virtual Tokens:', poolAfter.virtualTokens.toString());
    console.log('- Virtual SOL:', poolAfter.virtualSol.toString());
    console.log('- Collected SOL:', poolAfter.collectedSol.toString());
    
    // Kiểm tra các giá trị
    assert(finalVaultBalance > initialVaultBalance, 'Vault balance should increase');
    assert(finalBuyerBalance < initialBuyerBalance, 'Buyer balance should decrease');
    assert(poolAfter.virtualTokens.lt(poolBefore.virtualTokens), 'Virtual tokens should decrease');
    assert(poolAfter.virtualSol.gt(poolBefore.virtualSol), 'Virtual SOL should increase');
    
    // Update test data with new pool state
    saveTestData({
      ...testData,
      poolData: {
        virtualTokens: poolAfter.virtualTokens.toString(),
        virtualSol: poolAfter.virtualSol.toString(),
        collectedSol: poolAfter.collectedSol.toString(),
      }
    });
  });
});
