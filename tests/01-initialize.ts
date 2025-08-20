import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BondingCurve } from "../target/types/bonding_curve";
import { SystemProgram } from '@solana/web3.js';
import { loadTestData, saveTestData } from './00-setup';

describe('Bonding Curve - Initialize Pool', () => {
  // Load test data from previous steps
  const testData = loadTestData();
  if (!testData) {
    throw new Error('Test data not found. Run setup first.');
  }
  
  // Sử dụng creator làm wallet cho provider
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
  
  it('Initialize a new bonding curve pool', async () => {
    const { creator, pool, poolSolVault } = testData;
    
    // Định nghĩa thông tin pool
    const totalSupply = new anchor.BN(1_000_000); // 1 triệu token
    const milestoneSol = new anchor.BN(5 * anchor.web3.LAMPORTS_PER_SOL); // 5 SOL milestone
    
    // In thông tin các tài khoản để kiểm tra
    console.log('Creator public key:', creator.publicKey.toString());
    console.log('Pool public key:', pool.publicKey.toString());
    console.log('Pool SOL vault public key:', poolSolVault.publicKey.toString());
    
    // Kiểm tra số dư của creator
    const creatorBalance = await provider.connection.getBalance(creator.publicKey);
    console.log(`Creator balance before initialize: ${creatorBalance / anchor.web3.LAMPORTS_PER_SOL} SOL`);
    
    if (creatorBalance === 0) {
      throw new Error('Creator account has 0 SOL balance. Setup may not have completed successfully.');
    }
    
    // Gọi instruction initialize
    const tx = await program.methods
      .initialize(totalSupply, milestoneSol)
      .accounts({
        creator: creator.publicKey,
        pool: pool.publicKey,
        poolSolVault: poolSolVault.publicKey,
        systemProgram: SystemProgram.programId,
        rent: anchor.web3.SYSVAR_RENT_PUBKEY,
      } as any) // Sử dụng `as any` để tránh kiểm tra kiểu
      .signers([creator, pool])
      .rpc();
    
    console.log('Initialize transaction:', tx);
    
    // Fetch pool data to verify
    const poolAccount = await program.account.pool.fetch(pool.publicKey);
    
    console.log('Pool created:');
    console.log('- Creator:', poolAccount.creator.toString());
    console.log('- Total Supply:', poolAccount.totalSupply.toString());
    console.log('- Virtual Tokens:', poolAccount.virtualTokens.toString());
    console.log('- Milestone SOL:', poolAccount.milestoneSol.toString());
    
    // Update test data with pool data
    saveTestData({
      ...testData,
      poolData: {
        totalSupply: poolAccount.totalSupply.toString(),
        virtualTokens: poolAccount.virtualTokens.toString(),
        virtualSol: poolAccount.virtualSol.toString(),
        milestoneSol: poolAccount.milestoneSol.toString(),
      }
    });
    
    // Verify data is correct
    console.assert(
      poolAccount.creator.equals(creator.publicKey),
      'Creator mismatch'
    );
    console.assert(
      poolAccount.totalSupply.eq(totalSupply),
      'Total supply mismatch'
    );
    console.assert(
      poolAccount.virtualTokens.eq(totalSupply),
      'Virtual tokens should equal total supply initially'
    );
    console.assert(
      poolAccount.virtualSol.eq(new anchor.BN(0)),
      'Virtual SOL should start at 0'
    );
  });
});
