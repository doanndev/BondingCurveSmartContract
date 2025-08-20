import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BondingCurve } from "../target/types/bonding_curve";
import { SystemProgram } from '@solana/web3.js';
import { loadTestData } from './00-setup';
import assert from 'assert';

describe('Bonding Curve - Close Pool', () => {
  // Load test data from previous steps
  const testData = loadTestData();
  if (!testData) {
    throw new Error('Test data not found. Run setup first.');
  }
  
  // Sử dụng creator làm wallet cho provider (vì creator là người đóng pool)
  if (!testData.creator) {
    throw new Error('Creator keypair not found. Run setup first.');
  }
  
  // Configure the client to use the local cluster
  const connection = new anchor.web3.Connection("http://localhost:8899", "confirmed");
  const wallet = new anchor.Wallet(testData.creator);
  const provider = new anchor.AnchorProvider(
    connection,
    wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);
  
  // Khởi tạo chương trình
  const program = anchor.workspace.bondingCurve as Program<BondingCurve>;
  
  it('Close the bonding curve pool', async () => {
    if (!testData) {
      throw new Error('Test data not found. Run setup and initialize first.');
    }
    
    const { creator, pool, poolSolVault } = testData;
    
    // Lấy số dư ban đầu của creator và pool
    const initialCreatorBalance = await provider.connection.getBalance(creator.publicKey);
    const initialVaultBalance = await provider.connection.getBalance(poolSolVault.publicKey);
    
    console.log('Initial creator SOL balance:', initialCreatorBalance / anchor.web3.LAMPORTS_PER_SOL);
    console.log('Initial vault SOL balance:', initialVaultBalance / anchor.web3.LAMPORTS_PER_SOL);
    
    // Lấy thông tin pool trước khi đóng
    const poolBefore = await program.account.pool.fetch(pool.publicKey);
    console.log('Pool state before closing:');
    console.log('- Virtual Tokens:', poolBefore.virtualTokens.toString());
    console.log('- Virtual SOL:', poolBefore.virtualSol.toString());
    console.log('- Is Closed:', poolBefore.isClosed);
    
    // Gọi instruction close
    const tx = await program.methods
      .close()
      .accounts({
        creator: creator.publicKey,
        pool: pool.publicKey,
        poolSolVault: poolSolVault.publicKey,
        systemProgram: SystemProgram.programId,
      } as any) // Sử dụng `as any` để tránh kiểm tra kiểu
      .signers([creator])
      .rpc();
    
    console.log('Close transaction:', tx);
    
    // Lấy số dư sau khi đóng pool
    const finalCreatorBalance = await provider.connection.getBalance(creator.publicKey);
    const finalVaultBalance = await provider.connection.getBalance(poolSolVault.publicKey);
    
    console.log('Final creator SOL balance:', finalCreatorBalance / anchor.web3.LAMPORTS_PER_SOL);
    console.log('Final vault SOL balance:', finalVaultBalance / anchor.web3.LAMPORTS_PER_SOL);
    
    // Lấy thông tin pool sau khi đóng
    const poolAfter = await program.account.pool.fetch(pool.publicKey);
    console.log('Pool state after closing:');
    console.log('- Is Closed:', poolAfter.isClosed);
    
    // Kiểm tra các giá trị
    assert(finalVaultBalance === 0 || finalVaultBalance < initialVaultBalance, 'Vault balance should be zero or decreased');
    assert(finalCreatorBalance >= initialCreatorBalance, 'Creator balance should increase or stay the same');
    assert(poolAfter.isClosed === true, 'Pool should be marked as closed');
  });
});
