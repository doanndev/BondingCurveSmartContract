import * as anchor from "@project-serum/anchor";
import { Program } from "@project-serum/anchor";
import { BondingCurve } from "../target/types/bonding_curve";
import { PublicKey, Keypair } from '@solana/web3.js';
import { loadTestData } from './00-setup';

describe('Bonding Curve - List All Pools', () => {
  // Load test data from previous steps
  const testData = loadTestData();
  if (!testData) {
    throw new Error('Test data not found. Run setup first.');
  }
  
  // Sử dụng bất kỳ keypair nào có sẵn làm wallet
  const walletKeypair = testData.creator || testData.buyer || testData.seller || Keypair.generate();
  
  // Configure the client to use the local cluster
  const connection = new anchor.web3.Connection("http://localhost:8899", "confirmed");
  const wallet = new anchor.Wallet(walletKeypair);
  const provider = new anchor.AnchorProvider(
    connection,
    wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);
  
  // Khởi tạo chương trình
  const program = anchor.workspace.bondingCurve as Program<BondingCurve>;
  
  it('List all pools created on the contract', async () => {
    console.log('Searching for all pools created on the contract...');
    
    // Phương pháp 1: Tìm tất cả accounts của loại Pool
    // Điều này sẽ trả về tất cả accounts thuộc về program của bạn có cấu trúc Pool
    console.log('Method 1: Get all Pool accounts from program');
    
    const allPools = await program.account.pool.all();
    
    console.log(`Found ${allPools.length} pools:`);
    
    // In thông tin chi tiết về mỗi pool
    allPools.forEach((item, index) => {
      console.log(`\nPool #${index + 1}:`);
      console.log(`- Address: ${item.publicKey.toString()}`);
      console.log(`- Creator: ${item.account.creator.toString()}`);
      console.log(`- Total Supply: ${item.account.totalSupply.toString()}`);
      console.log(`- Virtual Tokens Remaining: ${item.account.virtualTokens.toString()}`);
      console.log(`- Virtual SOL: ${item.account.virtualSol.toString()}`);
      console.log(`- Collected SOL: ${item.account.collectedSol.toString()}`);
      console.log(`- Milestone SOL: ${item.account.milestoneSol.toString()}`);
      console.log(`- Is Closed: ${item.account.isClosed}`);
    });
    
    // Phương pháp 2: Lọc theo creator cụ thể (nếu bạn muốn chỉ xem pools của một creator)
    console.log('\n\nMethod 2: Filter pools by a specific creator');
    // Giả sử chúng ta đang tìm kiếm pools được tạo bởi một creator cụ thể
    // Đây có thể là creator từ file test trước đó
    
    try {
      // Đọc file test data nếu có
      const fs = require('fs');
      const path = require('path');
      const filePath = path.join(__dirname, 'test-data.json');
      
      if (fs.existsSync(filePath)) {
        const testData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        const creatorPubkey = testData.creator?.type === 'publicKey' ? 
          new PublicKey(testData.creator.address) : 
          null;
          
        if (creatorPubkey) {
          // Tìm tất cả pools của creator này
          const creatorPools = await program.account.pool.all([
            {
              memcmp: {
                offset: 8, // Skip discriminator
                bytes: creatorPubkey.toBase58()
              }
            }
          ]);
          
          console.log(`Found ${creatorPools.length} pools for creator ${creatorPubkey.toString()}:`);
          
          creatorPools.forEach((item, index) => {
            console.log(`\nCreator's Pool #${index + 1}:`);
            console.log(`- Address: ${item.publicKey.toString()}`);
            console.log(`- Total Supply: ${item.account.totalSupply.toString()}`);
            console.log(`- Virtual Tokens Remaining: ${item.account.virtualTokens.toString()}`);
            console.log(`- Is Closed: ${item.account.isClosed}`);
          });
        }
      }
    } catch (error) {
      console.log('No specific creator to filter by, or error loading test data:', error);
    }
    
    // Phương pháp 3: Nếu bạn biết chính xác seeds của PDA pool
    console.log('\n\nMethod 3: Find a specific pool by its deterministic PDA');
    
    try {
      // Giả sử chúng ta có một pool được tạo với một seed cụ thể
      // Ví dụ: "pool" + creator.publicKey + someOtherData
      const fs = require('fs');
      const path = require('path');
      const filePath = path.join(__dirname, 'test-data.json');
      
      if (fs.existsSync(filePath)) {
        const testData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        
        if (testData.pool?.publicKey) {
          const poolPubkey = new PublicKey(testData.pool.publicKey);
          console.log(`Looking for specific pool at address: ${poolPubkey.toString()}`);
          
          try {
            // Lấy thông tin pool
            const poolAccount = await program.account.pool.fetch(poolPubkey);
            
            console.log('Found specific pool:');
            console.log(`- Creator: ${poolAccount.creator.toString()}`);
            console.log(`- Total Supply: ${poolAccount.totalSupply.toString()}`);
            console.log(`- Virtual Tokens: ${poolAccount.virtualTokens.toString()}`);
            console.log(`- Is Closed: ${poolAccount.isClosed}`);
          } catch (err) {
            console.log('Error fetching specific pool:', err);
          }
        }
      }
    } catch (error) {
      console.log('Error trying to find specific pool:', error);
    }
  });
});
