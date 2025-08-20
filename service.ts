import * as anchor from "@coral-xyz/anchor";
import { BondingCurve } from "./target/types/bonding_curve";
import { AnchorProvider, Program, web3 } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Buffer } from 'buffer';

// Khai báo kiểu dữ liệu cho Pool
export type Pool = {
  address: string;
  creator: string;
  totalSupply: string;
  virtualTokens: string;
  virtualSol: string;
  collectedSol: string;
  milestoneSol: string;
  isClosed: boolean;
  price?: number;  // Giá hiện tại của token
  createdAt?: Date;
};

// Khai báo kiểu dữ liệu cho kết quả giao dịch
export type TransactionResult = {
  success: boolean;
  transactionId?: string;
  error?: string;
  amount?: string;
  price?: number;
};

export class BondingCurveService {
  private connection: Connection;
  private program: Program<BondingCurve>;
  private provider: AnchorProvider;
  
  constructor(
    walletAdapter: anchor.Wallet,
    rpcUrl: string = "http://localhost:8899"
  ) {
    // Khởi tạo connection và provider
    this.connection = new Connection(rpcUrl, "confirmed");
    this.provider = new AnchorProvider(
      this.connection,
      walletAdapter,
      { commitment: "confirmed" }
    );
    
    // Khởi tạo program
    anchor.setProvider(this.provider);
    
    // Lấy programId từ IDL
    // ID thực tế của program
    const programId = new PublicKey("Bh9mKXxE6yfAPtLxPBFH6X7UxQXQB5xpwRF58h91PsrB");
    
    // Khởi tạo program interface
    this.program = new Program(
      require("./target/idl/bonding_curve.json"),
      programId
    ) as Program<BondingCurve>;
  }
  
  /**
   * Lấy tất cả token pools đã tạo
   */
  async getAllPools(): Promise<Pool[]> {
    try {
      const allPools = await this.program.account.pool.all();
      
      return allPools.map(item => {
        const pool = item.account;
        
        // Tính giá hiện tại của token dựa trên công thức bonding curve
        // Giả sử công thức là: price = virtualSol / virtualTokens
        const virtualSol = new anchor.BN(pool.virtualSol.toString());
        const virtualTokens = new anchor.BN(pool.virtualTokens.toString());
        
        let currentPrice = 0;
        if (!virtualTokens.isZero()) {
          const priceInLamports = virtualSol.mul(new anchor.BN(LAMPORTS_PER_SOL)).div(virtualTokens);
          currentPrice = priceInLamports.toNumber() / LAMPORTS_PER_SOL;
        }
        
        return {
          address: item.publicKey.toString(),
          creator: pool.creator.toString(),
          totalSupply: pool.totalSupply.toString(),
          virtualTokens: pool.virtualTokens.toString(),
          virtualSol: pool.virtualSol.toString(),
          collectedSol: pool.collectedSol.toString(),
          milestoneSol: pool.milestoneSol.toString(),
          isClosed: pool.isClosed,
          price: currentPrice
        };
      });
    } catch (error) {
      console.error("Error fetching all pools:", error);
      return [];
    }
  }
  
  /**
   * Xem chi tiết token pool bằng địa chỉ
   */
  async getPoolDetails(poolAddress: string): Promise<Pool | null> {
    try {
      const poolPubkey = new PublicKey(poolAddress);
      const pool = await this.program.account.pool.fetch(poolPubkey);
      
      // Tính giá hiện tại của token
      const virtualSol = new anchor.BN(pool.virtualSol.toString());
      const virtualTokens = new anchor.BN(pool.virtualTokens.toString());
      
      let currentPrice = 0;
      if (!virtualTokens.isZero()) {
        const priceInLamports = virtualSol.mul(new anchor.BN(LAMPORTS_PER_SOL)).div(virtualTokens);
        currentPrice = priceInLamports.toNumber() / LAMPORTS_PER_SOL;
      }
      
      return {
        address: poolAddress,
        creator: pool.creator.toString(),
        totalSupply: pool.totalSupply.toString(),
        virtualTokens: pool.virtualTokens.toString(),
        virtualSol: pool.virtualSol.toString(),
        collectedSol: pool.collectedSol.toString(),
        milestoneSol: pool.milestoneSol.toString(),
        isClosed: pool.isClosed,
        price: currentPrice
      };
    } catch (error) {
      console.error(`Error fetching pool details for ${poolAddress}:`, error);
      return null;
    }
  }
  
  /**
   * Khởi tạo một token pool mới
   */
  async initializePool(
    totalSupply: number, 
    milestoneSol: number
  ): Promise<{success: boolean, poolAddress?: string, txId?: string, error?: string}> {
    try {
      const creator = this.provider.wallet.publicKey;
      const pool = Keypair.generate();
      const poolSolVault = Keypair.generate();
      
      // Chuyển đổi các tham số sang định dạng BN
      const totalSupplyBN = new anchor.BN(totalSupply);
      const milestoneSolBN = new anchor.BN(milestoneSol * LAMPORTS_PER_SOL);
      
      // Trước tiên, cần cấp SOL cho poolSolVault để nó rent exempt
      const vaultFundingTx = new web3.Transaction().add(
        SystemProgram.transfer({
          fromPubkey: creator,
          toPubkey: poolSolVault.publicKey,
          lamports: 0.01 * LAMPORTS_PER_SOL
        })
      );
      
      const fundVaultTxId = await this.provider.sendAndConfirm(
        vaultFundingTx, 
        [poolSolVault]
      );
      
      console.log("Vault funded with tx:", fundVaultTxId);
      
      // Gọi instruction initialize
      const tx = await this.program.methods
        .initialize(totalSupplyBN, milestoneSolBN)
        .accounts({
          creator: creator,
          pool: pool.publicKey,
          poolSolVault: poolSolVault.publicKey,
          systemProgram: SystemProgram.programId,
          rent: web3.SYSVAR_RENT_PUBKEY,
        })
        .signers([pool])
        .rpc();
      
      return {
        success: true,
        poolAddress: pool.publicKey.toString(),
        txId: tx
      };
    } catch (error) {
      console.error("Error initializing pool:", error);
      return {
        success: false,
        error: error.toString()
      };
    }
  }
  
  /**
   * Mua token từ một pool
   */
  async buyTokens(
    poolAddress: string, 
    solAmount: number
  ): Promise<TransactionResult> {
    try {
      const buyer = this.provider.wallet.publicKey;
      const poolPubkey = new PublicKey(poolAddress);
      
      // Lấy thông tin pool
      const poolAccount = await this.program.account.pool.fetch(poolPubkey);
      
      // Kiểm tra xem pool có đóng không
      if (poolAccount.isClosed) {
        return {
          success: false,
          error: "Pool has been closed"
        };
      }
      
      // Tìm địa chỉ pool sol vault
      const poolSolVault = poolAccount.poolSolVault;
      
      // Tính toán số lượng token sẽ nhận được (đơn giản hóa, cần điều chỉnh theo công thức thực tế)
      const virtualSolBefore = new anchor.BN(poolAccount.virtualSol.toString());
      const virtualTokensBefore = new anchor.BN(poolAccount.virtualTokens.toString());
      const solAmountBN = new anchor.BN(solAmount * LAMPORTS_PER_SOL);
      
      // Gọi instruction buy
      const tx = await this.program.methods
        .buy(solAmountBN)
        .accounts({
          buyer: buyer,
          pool: poolPubkey,
          poolSolVault: poolSolVault,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
        
      // Lấy thông tin pool sau khi mua
      const poolAfter = await this.program.account.pool.fetch(poolPubkey);
      const virtualSolAfter = new anchor.BN(poolAfter.virtualSol.toString());
      const virtualTokensAfter = new anchor.BN(poolAfter.virtualTokens.toString());
      
      // Số token nhận được = số token trước - số token sau
      const tokensReceived = virtualTokensBefore.sub(virtualTokensAfter).toString();
      
      // Tính giá mua
      const priceInSol = solAmount / Number(tokensReceived);
      
      return {
        success: true,
        transactionId: tx,
        amount: tokensReceived,
        price: priceInSol
      };
    } catch (error) {
      console.error("Error buying tokens:", error);
      return {
        success: false,
        error: error.toString()
      };
    }
  }
  
  /**
   * Bán token về pool
   */
  async sellTokens(
    poolAddress: string, 
    tokenAmount: number
  ): Promise<TransactionResult> {
    try {
      const seller = this.provider.wallet.publicKey;
      const poolPubkey = new PublicKey(poolAddress);
      
      // Lấy thông tin pool
      const poolAccount = await this.program.account.pool.fetch(poolPubkey);
      
      // Kiểm tra xem pool có đóng không
      if (poolAccount.isClosed) {
        return {
          success: false,
          error: "Pool has been closed"
        };
      }
      
      // Tìm địa chỉ pool sol vault
      const poolSolVault = poolAccount.poolSolVault;
      
      // Chuyển đổi số lượng token sang BN
      const tokenAmountBN = new anchor.BN(tokenAmount);
      
      // Lấy thông tin pool trước khi bán
      const virtualSolBefore = new anchor.BN(poolAccount.virtualSol.toString());
      const virtualTokensBefore = new anchor.BN(poolAccount.virtualTokens.toString());
      
      // Gọi instruction sell
      const tx = await this.program.methods
        .sell(tokenAmountBN)
        .accounts({
          seller: seller,
          pool: poolPubkey,
          poolSolVault: poolSolVault,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      
      // Lấy thông tin pool sau khi bán
      const poolAfter = await this.program.account.pool.fetch(poolPubkey);
      const virtualSolAfter = new anchor.BN(poolAfter.virtualSol.toString());
      
      // SOL nhận được = virtualSol trước - virtualSol sau
      const solReceived = virtualSolBefore.sub(virtualSolAfter).toNumber() / LAMPORTS_PER_SOL;
      
      // Tính giá bán
      const priceInSol = solReceived / tokenAmount;
      
      return {
        success: true,
        transactionId: tx,
        amount: solReceived.toString(),
        price: priceInSol
      };
    } catch (error) {
      console.error("Error selling tokens:", error);
      return {
        success: false,
        error: error.toString()
      };
    }
  }
  
  /**
   * Đóng một pool (chỉ creator mới có thể đóng)
   */
  async closePool(poolAddress: string): Promise<{success: boolean, txId?: string, error?: string}> {
    try {
      const creator = this.provider.wallet.publicKey;
      const poolPubkey = new PublicKey(poolAddress);
      
      // Lấy thông tin pool
      const poolAccount = await this.program.account.pool.fetch(poolPubkey);
      
      // Kiểm tra xem người gọi có phải là creator không
      if (!poolAccount.creator.equals(creator)) {
        return {
          success: false,
          error: "Only the creator can close the pool"
        };
      }
      
      // Tìm địa chỉ pool sol vault
      const poolSolVault = poolAccount.poolSolVault;
      
      // Gọi instruction close
      const tx = await this.program.methods
        .close()
        .accounts({
          creator: creator,
          pool: poolPubkey,
          poolSolVault: poolSolVault,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      
      return {
        success: true,
        txId: tx
      };
    } catch (error) {
      console.error("Error closing pool:", error);
      return {
        success: false,
        error: error.toString()
      };
    }
  }
  
  /**
   * Lấy số dư SOL hiện tại của ví
   */
  async getWalletBalance(): Promise<number> {
    try {
      const walletPubkey = this.provider.wallet.publicKey;
      const balance = await this.connection.getBalance(walletPubkey);
      return balance / LAMPORTS_PER_SOL;
    } catch (error) {
      console.error("Error getting wallet balance:", error);
      return 0;
    }
  }
  
  /**
   * Lọc pool theo creator
   */
  async getPoolsByCreator(creatorAddress: string): Promise<Pool[]> {
    try {
      const creatorPubkey = new PublicKey(creatorAddress);
      
      const pools = await this.program.account.pool.all([
        {
          memcmp: {
            offset: 8, // Bỏ qua discriminator
            bytes: creatorPubkey.toBase58()
          }
        }
      ]);
      
      return pools.map(item => {
        const pool = item.account;
        
        // Tính giá hiện tại của token
        const virtualSol = new anchor.BN(pool.virtualSol.toString());
        const virtualTokens = new anchor.BN(pool.virtualTokens.toString());
        
        let currentPrice = 0;
        if (!virtualTokens.isZero()) {
          const priceInLamports = virtualSol.mul(new anchor.BN(LAMPORTS_PER_SOL)).div(virtualTokens);
          currentPrice = priceInLamports.toNumber() / LAMPORTS_PER_SOL;
        }
        
        return {
          address: item.publicKey.toString(),
          creator: pool.creator.toString(),
          totalSupply: pool.totalSupply.toString(),
          virtualTokens: pool.virtualTokens.toString(),
          virtualSol: pool.virtualSol.toString(),
          collectedSol: pool.collectedSol.toString(),
          milestoneSol: pool.milestoneSol.toString(),
          isClosed: pool.isClosed,
          price: currentPrice
        };
      });
    } catch (error) {
      console.error(`Error fetching pools for creator ${creatorAddress}:`, error);
      return [];
    }
  }
  
  /**
   * Tính số token sẽ nhận được khi mua với lượng SOL xác định
   */
  async calculateTokensForSol(poolAddress: string, solAmount: number): Promise<{
    tokensReceived: string;
    price: number;
  }> {
    try {
      const poolPubkey = new PublicKey(poolAddress);
      const pool = await this.program.account.pool.fetch(poolPubkey);
      
      // Lấy các giá trị hiện tại của pool
      const virtualSol = new anchor.BN(pool.virtualSol.toString());
      const virtualTokens = new anchor.BN(pool.virtualTokens.toString());
      const solAmountBN = new anchor.BN(solAmount * LAMPORTS_PER_SOL);
      
      // Dựa vào công thức bonding curve: tokensBought = virtualTokens - (virtualTokens * virtualSol / (virtualSol + solAmount))
      const newVirtualSol = virtualSol.add(solAmountBN);
      const numerator = virtualTokens.mul(virtualSol);
      const tokensAfterBuy = numerator.div(newVirtualSol);
      const tokensReceived = virtualTokens.sub(tokensAfterBuy);
      
      // Tính giá mua
      const priceInSol = solAmount / tokensReceived.toNumber();
      
      return {
        tokensReceived: tokensReceived.toString(),
        price: priceInSol
      };
    } catch (error) {
      console.error("Error calculating tokens for SOL:", error);
      return {
        tokensReceived: "0",
        price: 0
      };
    }
  }
  
  /**
   * Tính số SOL sẽ nhận được khi bán một lượng token xác định
   */
  async calculateSolForTokens(poolAddress: string, tokenAmount: number): Promise<{
    solReceived: string;
    price: number;
  }> {
    try {
      const poolPubkey = new PublicKey(poolAddress);
      const pool = await this.program.account.pool.fetch(poolPubkey);
      
      // Lấy các giá trị hiện tại của pool
      const virtualSol = new anchor.BN(pool.virtualSol.toString());
      const virtualTokens = new anchor.BN(pool.virtualTokens.toString());
      const tokenAmountBN = new anchor.BN(tokenAmount);
      
      // Dựa vào công thức bonding curve: solReceived = virtualSol - (virtualSol * virtualTokens / (virtualTokens + tokenAmount))
      const newVirtualTokens = virtualTokens.add(tokenAmountBN);
      const numerator = virtualSol.mul(virtualTokens);
      const solAfterSell = numerator.div(newVirtualTokens);
      const solReceived = virtualSol.sub(solAfterSell);
      
      // Chuyển đổi sang SOL
      const solReceivedInSol = solReceived.toNumber() / LAMPORTS_PER_SOL;
      
      // Tính giá bán
      const priceInSol = solReceivedInSol / tokenAmount;
      
      return {
        solReceived: solReceivedInSol.toString(),
        price: priceInSol
      };
    } catch (error) {
      console.error("Error calculating SOL for tokens:", error);
      return {
        solReceived: "0",
        price: 0
      };
    }
  }
}
