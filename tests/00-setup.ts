import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BondingCurve } from "../target/types/bonding_curve";
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js';
import * as fs from 'fs';
import * as path from 'path';

// Đường dẫn đến các file keypair
const CREATOR_KEYPAIR_FILE = path.join(__dirname, 'keypairs', 'creator.json');
const BUYER_KEYPAIR_FILE = path.join(__dirname, 'keypairs', 'buyer.json');
const SELLER_KEYPAIR_FILE = path.join(__dirname, 'keypairs', 'seller.json');
const POOL_KEYPAIR_FILE = path.join(__dirname, 'keypairs', 'pool.json');
const POOL_SOL_VAULT_KEYPAIR_FILE = path.join(__dirname, 'keypairs', 'pool_sol_vault.json');
const TEST_DATA_FILE = path.join(__dirname, 'keypairs', 'test-data.json');

// Đảm bảo thư mục keypairs tồn tại
function ensureKeypairDirExists() {
  const keypairsDir = path.join(__dirname, 'keypairs');
  if (!fs.existsSync(keypairsDir)) {
    fs.mkdirSync(keypairsDir, { recursive: true });
  }
}

// Lưu keypair ra file
function saveKeypair(keypair: Keypair, filePath: string) {
  ensureKeypairDirExists();
  const data = Array.from(keypair.secretKey);
  fs.writeFileSync(filePath, JSON.stringify(data));
  console.log(`Saved keypair to ${filePath}`);
}

// Load keypair từ file
function loadKeypair(filePath: string): Keypair | null {
  try {
    if (fs.existsSync(filePath)) {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      return Keypair.fromSecretKey(Uint8Array.from(data));
    }
  } catch (error) {
    console.error(`Error loading keypair from ${filePath}:`, error);
  }
  return null;
}

// Hàm lưu test data (không bao gồm keypairs)
export function saveTestData(data: any) {
  ensureKeypairDirExists();
  
  // Lưu các keypair ra file riêng nếu có
  if (data.creator instanceof Keypair) {
    saveKeypair(data.creator, CREATOR_KEYPAIR_FILE);
  }
  if (data.buyer instanceof Keypair) {
    saveKeypair(data.buyer, BUYER_KEYPAIR_FILE);
  }
  if (data.seller instanceof Keypair) {
    saveKeypair(data.seller, SELLER_KEYPAIR_FILE);
  }
  if (data.pool instanceof Keypair) {
    saveKeypair(data.pool, POOL_KEYPAIR_FILE);
  }
  if (data.poolSolVault instanceof Keypair) {
    saveKeypair(data.poolSolVault, POOL_SOL_VAULT_KEYPAIR_FILE);
  }
  
  // Lưu data khác vào file test-data.json
  const otherData = { ...data };
  delete otherData.creator;
  delete otherData.buyer;
  delete otherData.seller;
  delete otherData.pool;
  delete otherData.poolSolVault;
  
  fs.writeFileSync(TEST_DATA_FILE, JSON.stringify(otherData, (key, value) => {
    if (value instanceof PublicKey) {
      return {
        type: 'publicKey',
        address: value.toBase58()
      };
    }
    return value;
  }, 2));
}

// Hàm load test data
export function loadTestData() {
  try {
    ensureKeypairDirExists();
    
    // Khôi phục các keypair
    const creator = loadKeypair(CREATOR_KEYPAIR_FILE);
    const buyer = loadKeypair(BUYER_KEYPAIR_FILE);
    const seller = loadKeypair(SELLER_KEYPAIR_FILE);
    const pool = loadKeypair(POOL_KEYPAIR_FILE);
    const poolSolVault = loadKeypair(POOL_SOL_VAULT_KEYPAIR_FILE);
    
    // Khôi phục data khác
    let otherData = {};
    if (fs.existsSync(TEST_DATA_FILE)) {
      otherData = JSON.parse(fs.readFileSync(TEST_DATA_FILE, 'utf-8'));
      
      // Chuyển đổi lại các PublicKey
      for (const key in otherData) {
        const value = otherData[key];
        if (value && value.type === 'publicKey') {
          otherData[key] = new PublicKey(value.address);
        }
      }
    }
    
    // Kiểm tra và thông báo nếu thiếu keypair
    if (!creator) console.log('Warning: Creator keypair not found');
    if (!buyer) console.log('Warning: Buyer keypair not found');
    if (!seller) console.log('Warning: Seller keypair not found');
    if (!pool) console.log('Warning: Pool keypair not found');
    if (!poolSolVault) console.log('Warning: Pool SOL vault keypair not found');
    
    return {
      creator,
      buyer,
      seller,
      pool,
      poolSolVault,
      ...otherData
    };
  } catch (error) {
    console.error('Error loading test data:', error);
    return null;
  }
}

// Setup global test environment
describe('Bonding Curve Test Setup', () => {
  // Configure the client to use the local cluster
  const connection = new anchor.web3.Connection("http://localhost:8899", "confirmed");
  
  // Khởi tạo provider và program với một payer mặc định
  const payerKeypair = Keypair.generate();
  const wallet = new anchor.Wallet(payerKeypair);
  const provider = new anchor.AnchorProvider(
    connection, 
    wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);
  
  // Khởi tạo chương trình
  const program = anchor.workspace.bondingCurve as Program<BondingCurve>;
  
  it('Setup test environment', async () => {
    // Tạo hoặc tải các keypair hiện có
    let creator = loadKeypair(CREATOR_KEYPAIR_FILE);
    let buyer = loadKeypair(BUYER_KEYPAIR_FILE);
    let seller = loadKeypair(SELLER_KEYPAIR_FILE);
    let pool = loadKeypair(POOL_KEYPAIR_FILE);
    let poolSolVault = loadKeypair(POOL_SOL_VAULT_KEYPAIR_FILE);
    
    // Tạo mới nếu chưa có
    if (!creator) {
      creator = Keypair.generate();
      console.log('Created new creator keypair');
    }
    if (!buyer) {
      buyer = Keypair.generate();
      console.log('Created new buyer keypair');
    }
    if (!seller) {
      seller = Keypair.generate();
      console.log('Created new seller keypair');
    }
    if (!pool) {
      pool = Keypair.generate();
      console.log('Created new pool keypair');
    }
    if (!poolSolVault) {
      poolSolVault = Keypair.generate();
      console.log('Created new pool SOL vault keypair');
    }
    
    try {
      console.log('Using payer with public key:', payerKeypair.publicKey.toString());
      
      // Lấy airdrop cho payer đầu tiên
      console.log('Requesting airdrop for payer...');
      const airdropSig = await connection.requestAirdrop(
        payerKeypair.publicKey, 
        100 * anchor.web3.LAMPORTS_PER_SOL
      );
      
      // Đợi xác nhận với phương pháp đáng tin cậy hơn
      console.log('Confirming airdrop transaction...');
      const latestBlockhash = await connection.getLatestBlockhash();
      await connection.confirmTransaction({
        signature: airdropSig,
        blockhash: latestBlockhash.blockhash,
        lastValidBlockHeight: latestBlockhash.lastValidBlockHeight
      });
      
      // Kiểm tra số dư của payer sau airdrop
      const payerBalance = await connection.getBalance(payerKeypair.publicKey);
      console.log(`Payer balance after airdrop: ${payerBalance / anchor.web3.LAMPORTS_PER_SOL} SOL`);
      
      if (payerBalance < 50 * anchor.web3.LAMPORTS_PER_SOL) {
        throw new Error('Payer did not receive enough SOL from airdrop');
      }
      
      // Đợi một chút để đảm bảo airdrop được xử lý hoàn toàn
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      console.log('Transferring SOL from payer to test accounts...');
      
      // Chuyển SOL từ payer đến creator
      console.log('Funding creator...');
      const creatorTx = new anchor.web3.Transaction().add(
        anchor.web3.SystemProgram.transfer({
          fromPubkey: payerKeypair.publicKey,
          toPubkey: creator.publicKey,
          lamports: 10 * anchor.web3.LAMPORTS_PER_SOL
        })
      );
      
      const creatorBlockhash = await connection.getLatestBlockhash();
      creatorTx.recentBlockhash = creatorBlockhash.blockhash;
      creatorTx.feePayer = payerKeypair.publicKey;
      
      const signedCreatorTx = await wallet.signTransaction(creatorTx);
      const creatorTxId = await connection.sendRawTransaction(signedCreatorTx.serialize());
      
      await connection.confirmTransaction({
        signature: creatorTxId,
        blockhash: creatorBlockhash.blockhash,
        lastValidBlockHeight: creatorBlockhash.lastValidBlockHeight
      });
      
      console.log('Creator funded with tx:', creatorTxId);
      
      // Chuyển SOL từ payer đến buyer với cách tương tự
      console.log('Funding buyer...');
      const buyerTx = new anchor.web3.Transaction().add(
        anchor.web3.SystemProgram.transfer({
          fromPubkey: payerKeypair.publicKey,
          toPubkey: buyer.publicKey,
          lamports: 10 * anchor.web3.LAMPORTS_PER_SOL
        })
      );
      
      const buyerBlockhash = await connection.getLatestBlockhash();
      buyerTx.recentBlockhash = buyerBlockhash.blockhash;
      buyerTx.feePayer = payerKeypair.publicKey;
      
      const signedBuyerTx = await wallet.signTransaction(buyerTx);
      const buyerTxId = await connection.sendRawTransaction(signedBuyerTx.serialize());
      
      await connection.confirmTransaction({
        signature: buyerTxId,
        blockhash: buyerBlockhash.blockhash,
        lastValidBlockHeight: buyerBlockhash.lastValidBlockHeight
      });
      
      console.log('Buyer funded with tx:', buyerTxId);
      
      // Chuyển SOL từ payer đến seller
      console.log('Funding seller...');
      const sellerTx = new anchor.web3.Transaction().add(
        anchor.web3.SystemProgram.transfer({
          fromPubkey: payerKeypair.publicKey,
          toPubkey: seller.publicKey,
          lamports: 10 * anchor.web3.LAMPORTS_PER_SOL
        })
      );
      
      const sellerBlockhash = await connection.getLatestBlockhash();
      sellerTx.recentBlockhash = sellerBlockhash.blockhash;
      sellerTx.feePayer = payerKeypair.publicKey;
      
      const signedSellerTx = await wallet.signTransaction(sellerTx);
      const sellerTxId = await connection.sendRawTransaction(signedSellerTx.serialize());
      
      await connection.confirmTransaction({
        signature: sellerTxId,
        blockhash: sellerBlockhash.blockhash,
        lastValidBlockHeight: sellerBlockhash.lastValidBlockHeight
      });
      
      console.log('Seller funded with tx:', sellerTxId);
      
      // Chuyển SOL từ payer đến vault
      console.log('Funding vault...');
      const vaultTx = new anchor.web3.Transaction().add(
        anchor.web3.SystemProgram.transfer({
          fromPubkey: payerKeypair.publicKey,
          toPubkey: poolSolVault.publicKey,
          lamports: 2 * anchor.web3.LAMPORTS_PER_SOL
        })
      );
      
      const vaultBlockhash = await connection.getLatestBlockhash();
      vaultTx.recentBlockhash = vaultBlockhash.blockhash;
      vaultTx.feePayer = payerKeypair.publicKey;
      
      const signedVaultTx = await wallet.signTransaction(vaultTx);
      const vaultTxId = await connection.sendRawTransaction(signedVaultTx.serialize());
      
      await connection.confirmTransaction({
        signature: vaultTxId,
        blockhash: vaultBlockhash.blockhash,
        lastValidBlockHeight: vaultBlockhash.lastValidBlockHeight
      });
      
      console.log('Vault funded with tx:', vaultTxId);
      
      // Đợi một chút để giao dịch được xử lý hoàn toàn
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // In thông tin các accounts
      console.log('Creator address:', creator.publicKey.toString());
      console.log('Buyer address:', buyer.publicKey.toString());
      console.log('Seller address:', seller.publicKey.toString());
      console.log('Pool address:', pool.publicKey.toString());
      console.log('Vault address:', poolSolVault.publicKey.toString());
      
      // Kiểm tra số dư
      const creatorBalance = await connection.getBalance(creator.publicKey);
      const buyerBalance = await connection.getBalance(buyer.publicKey);
      const sellerBalance = await connection.getBalance(seller.publicKey);
      const vaultBalance = await connection.getBalance(poolSolVault.publicKey);
      
      console.log(`Creator balance: ${creatorBalance / anchor.web3.LAMPORTS_PER_SOL} SOL`);
      console.log(`Buyer balance: ${buyerBalance / anchor.web3.LAMPORTS_PER_SOL} SOL`);
      console.log(`Seller balance: ${sellerBalance / anchor.web3.LAMPORTS_PER_SOL} SOL`);
      console.log(`Vault balance: ${vaultBalance / anchor.web3.LAMPORTS_PER_SOL} SOL`);
      
      // Lưu các keypair riêng rẽ
      saveKeypair(creator, CREATOR_KEYPAIR_FILE);
      saveKeypair(buyer, BUYER_KEYPAIR_FILE);
      saveKeypair(seller, SELLER_KEYPAIR_FILE);
      saveKeypair(pool, POOL_KEYPAIR_FILE);
      saveKeypair(poolSolVault, POOL_SOL_VAULT_KEYPAIR_FILE);
      
      // Lưu các thông tin khác
      saveTestData({
        programId: program.programId,
      });
      
      console.log('Test setup completed, data saved for subsequent tests.');
    } catch (error) {
      console.error('Error during setup:', error);
      throw error;
    }
  });
});
