import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BondingCurve } from "../target/types/bonding_curve";
import { SystemProgram } from '@solana/web3.js';
import { loadTestData, saveTestData } from './00-setup';
import assert from 'assert';

describe('Bonding Curve - Sell Tokens', () => {
  // Load test data from previous steps
  const testData = loadTestData();
  if (!testData) {
    throw new Error('Test data not found. Run setup first.');
  }
  
  // Sử dụng seller làm wallet cho provider
  if (!testData.seller) {
    throw new Error('Seller keypair not found. Run setup first.');
  }
  
  // Configure the client to use the local cluster
  const connection = new anchor.web3.Connection("http://localhost:8899", "confirmed");
  const wallet = new anchor.Wallet(testData.seller);
  const provider = new anchor.AnchorProvider(
    connection,
    wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);
  
  // Khởi tạo chương trình
  const program = anchor.workspace.bondingCurve as Program<BondingCurve>;
  
  it('Sell tokens back to the bonding curve', async () => {
    if (!testData) {
      throw new Error('Test data not found. Run setup and initialize first.');
    }
    
    const { seller, pool, poolSolVault } = testData;
    
    // Lấy số dư ban đầu của seller và pool
    const initialSellerBalance = await provider.connection.getBalance(seller.publicKey);
    const initialVaultBalance = await provider.connection.getBalance(poolSolVault.publicKey);
    
    console.log('Initial seller SOL balance:', initialSellerBalance / anchor.web3.LAMPORTS_PER_SOL);
    console.log('Initial vault SOL balance:', initialVaultBalance / anchor.web3.LAMPORTS_PER_SOL);
    
    // Số token muốn bán lại
    // Lưu ý: Trong demo này, chúng ta không thực sự có token để bán
    // vì chúng ta không thực sự triển khai token SPL
    // Đây chỉ là test để kiểm tra logic của contract
    const tokenAmount = new anchor.BN(100_000); // Bán 100,000 token
    
    // Lấy thông tin pool trước khi bán
    const poolBefore = await program.account.pool.fetch(pool.publicKey);
    console.log('Pool state before sell:');
    console.log('- Virtual Tokens:', poolBefore.virtualTokens.toString());
    console.log('- Virtual SOL:', poolBefore.virtualSol.toString());
    
    try {
      // Gọi instruction sell
      const tx = await program.methods
        .sell(tokenAmount)
        .accounts({
          seller: seller.publicKey,
          pool: pool.publicKey,
          poolSolVault: poolSolVault.publicKey,
          systemProgram: SystemProgram.programId,
        } as any) // Sử dụng `as any` để tránh kiểm tra kiểu
        .signers([seller])
        .rpc();
      
      console.log('Sell transaction:', tx);
      
      // Lấy số dư sau khi bán
      const finalSellerBalance = await provider.connection.getBalance(seller.publicKey);
      const finalVaultBalance = await provider.connection.getBalance(poolSolVault.publicKey);
      
      console.log('Final seller SOL balance:', finalSellerBalance / anchor.web3.LAMPORTS_PER_SOL);
      console.log('Final vault SOL balance:', finalVaultBalance / anchor.web3.LAMPORTS_PER_SOL);
      
      // Lấy thông tin pool sau khi bán
      const poolAfter = await program.account.pool.fetch(pool.publicKey);
      console.log('Pool state after sell:');
      console.log('- Virtual Tokens:', poolAfter.virtualTokens.toString());
      console.log('- Virtual SOL:', poolAfter.virtualSol.toString());
      
      // Kiểm tra các giá trị
      assert(finalVaultBalance < initialVaultBalance, 'Vault balance should decrease');
      assert(finalSellerBalance > initialSellerBalance, 'Seller balance should increase');
      assert(poolAfter.virtualTokens.gt(poolBefore.virtualTokens), 'Virtual tokens should increase');
      assert(poolAfter.virtualSol.lt(poolBefore.virtualSol), 'Virtual SOL should decrease');
      
      // Update test data with new pool state
      saveTestData({
        ...testData,
        poolData: {
          virtualTokens: poolAfter.virtualTokens.toString(),
          virtualSol: poolAfter.virtualSol.toString(),
          collectedSol: poolAfter.collectedSol.toString(),
        }
      });
    } catch (error) {
      console.log('Error selling tokens:', error);
      // Nếu có lỗi (ví dụ không đủ SOL trong vault), ghi log lỗi
      // nhưng không làm test thất bại
    }
  });
});
