use anchor_lang::prelude::*;

declare_id!("3QY92DU3DXaQFHRqwK8SrYvkGstT6bSzqRoWkxSSRZhi");

#[program]
pub mod bonding_curve {
    use super::*;

    // Hàm khởi tạo pool token
    pub fn initialize(ctx: Context<Initialize>, total_supply: u64, milestone_sol: u64) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        
        pool.creator = ctx.accounts.creator.key();
        pool.total_supply = total_supply;
        pool.virtual_tokens = total_supply;
        pool.virtual_sol = 1000;
        pool.collected_sol = 0;
        pool.milestone_sol = milestone_sol;
        pool.is_closed = false;
        
        msg!("Pool initialized with {} total supply", total_supply);
        Ok(())
    }

    // Hàm mua token
    pub fn buy(ctx: Context<Buy>, amount_sol: u64) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        
        // Kiểm tra pool chưa đóng
        require!(!pool.is_closed, BondingCurveError::PoolClosed);
        
        // Tính giá token theo đường cong tuyến tính 
        let price = if pool.virtual_tokens > 0 {
            (pool.virtual_sol as f64) / (pool.virtual_tokens as f64)
        } else {
            0.01
        };
        
        // Tính số token sẽ nhận được
        let mut tokens_to_buy = (amount_sol as f64 / price) as u64;
        if tokens_to_buy > pool.virtual_tokens {
            tokens_to_buy = pool.virtual_tokens;
        }
        
        // Phí 1%
        let fee = tokens_to_buy / 100;
        let actual_tokens = tokens_to_buy - fee;
        
        let ix = anchor_lang::solana_program::system_instruction::transfer(
            &ctx.accounts.buyer.key(),
            &ctx.accounts.pool_sol_vault.key(),
            amount_sol,
        );
        
        anchor_lang::solana_program::program::invoke(
            &ix,
            &[
                ctx.accounts.buyer.to_account_info(),
                ctx.accounts.pool_sol_vault.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
            ],
        )?;
        
        // Cập nhật trạng thái pool
        pool.virtual_tokens -= tokens_to_buy;
        pool.virtual_sol += amount_sol;
        pool.collected_sol += amount_sol;
        
        if pool.collected_sol >= pool.milestone_sol {
            pool.is_closed = true;
        }
        
        msg!("Bought {} tokens for {} SOL", actual_tokens, amount_sol);
        Ok(())
    }

    // Hàm bán token
    pub fn sell(ctx: Context<Sell>, token_amount: u64) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        
        require!(!pool.is_closed, BondingCurveError::PoolClosed);
        
        // Tính giá token
        let price = if pool.virtual_tokens > 0 {
            (pool.virtual_sol as f64) / (pool.virtual_tokens as f64)
        } else {
            0.01
        };
        
        let sol_to_receive = (token_amount as f64 * price) as u64;
        
        // Phí 1%
        let fee = sol_to_receive / 100;
        let actual_sol = sol_to_receive - fee;
        

        let sol_vault_balance = ctx.accounts.pool_sol_vault.to_account_info().lamports();
        require!(sol_vault_balance >= actual_sol, BondingCurveError::InsufficientSol);
        
        **ctx.accounts.pool_sol_vault.to_account_info().try_borrow_mut_lamports()? -= actual_sol;
        **ctx.accounts.seller.to_account_info().try_borrow_mut_lamports()? += actual_sol;
        
        pool.virtual_tokens += token_amount;
        pool.virtual_sol -= sol_to_receive;
        
        msg!("Sold {} tokens for {} SOL", token_amount, actual_sol);
        Ok(())
    }

    pub fn close(ctx: Context<Close>) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        
        // Chỉ creator mới được nhận tiền khi pool graduate
        require!(ctx.accounts.creator.key() == pool.creator, BondingCurveError::Unauthorized);
        
        // Kiểm tra xem pool đã đạt mốc graduate chưa
        require!(pool.collected_sol >= pool.milestone_sol, BondingCurveError::MilestoneNotReached);
        
        // Đánh dấu pool đã đóng
        pool.is_closed = true;
        
        // Transfer SOL còn lại từ vault về creator
        let sol_vault_balance = ctx.accounts.pool_sol_vault.to_account_info().lamports();
        **ctx.accounts.pool_sol_vault.to_account_info().try_borrow_mut_lamports()? -= sol_vault_balance;
        **ctx.accounts.creator.to_account_info().try_borrow_mut_lamports()? += sol_vault_balance;
        
        msg!("Pool graduated and closed. {} SOL returned to creator", sol_vault_balance);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    
    #[account(
        init,
        payer = creator,
        space = 8 + 32 + 8 + 8 + 8 + 8 + 8 + 1  // Space for Pool struct
    )]
    pub pool: Account<'info, Pool>,
    
    #[account(mut)]
    pub pool_sol_vault: UncheckedAccount<'info>,
    
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct Buy<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    
    #[account(mut)]
    pub pool: Account<'info, Pool>,
    
    #[account(mut)]
    pub pool_sol_vault: UncheckedAccount<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Sell<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    
    #[account(mut)]
    pub pool: Account<'info, Pool>,
    
    #[account(mut)]
    pub pool_sol_vault: UncheckedAccount<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Close<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    
    #[account(
        mut,
        constraint = pool.creator == creator.key()
    )]
    pub pool: Account<'info, Pool>,
    
    #[account(mut)]
    pub pool_sol_vault: UncheckedAccount<'info>,
    
    pub system_program: Program<'info, System>,
}

#[account]
#[derive(Default)]
pub struct Pool {
    pub creator: Pubkey,          
    pub total_supply: u64,           
    pub virtual_tokens: u64,          
    pub virtual_sol: u64,             
    pub collected_sol: u64,          
    pub milestone_sol: u64,           
    pub is_closed: bool,              
}

#[error_code]
pub enum BondingCurveError {
    #[msg("Pool is already closed")]
    PoolClosed,
    #[msg("Not enough SOL in pool")]
    InsufficientSol,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Milestone not reached yet")]
    MilestoneNotReached,
}
