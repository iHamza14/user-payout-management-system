const { getDb } = require('../db/database');
const { v4: uuidv4 } = require('uuid');

class WithdrawalService {
  /**
   * Request a withdrawal from the user's available balance.
   * Business Rule 3:
   * - A user can make only one payout withdrawal every 24 hours.
   */
  static async requestWithdrawal(userId, amount) {
    if (amount <= 0) {
      throw new Error('Withdrawal amount must be greater than 0.');
    }

    const db = await getDb();
    await db.exec('BEGIN TRANSACTION');

    try {
      const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);

      if (!user) {
        throw new Error('User not found.');
      }

      // Check 24-hour restriction
      if (user.last_withdrawal_at) {
        const lastWithdrawalTime = new Date(user.last_withdrawal_at).getTime();
        const currentTime = new Date().getTime();
        const hoursSinceLastWithdrawal = (currentTime - lastWithdrawalTime) / (1000 * 60 * 60);

        if (hoursSinceLastWithdrawal < 24) {
          await db.exec('ROLLBACK');
          return { success: false, message: 'You can only make one withdrawal every 24 hours.' };
        }
      }

      // Check balance
      if (user.withdrawable_balance < amount) {
        await db.exec('ROLLBACK');
        return { success: false, message: 'Insufficient withdrawable balance.' };
      }

      // 1. Deduct balance and update last_withdrawal_at
      await db.run(
        `UPDATE users 
         SET withdrawable_balance = withdrawable_balance - ?, 
             last_withdrawal_at = CURRENT_TIMESTAMP 
         WHERE id = ?`,
        [amount, userId]
      );

      // 2. Create initiated payout record
      const payoutId = uuidv4();
      await db.run(
        `INSERT INTO payouts (id, user_id, amount, status, type) 
         VALUES (?, ?, ?, 'initiated', 'withdrawal')`,
        [payoutId, userId, amount]
      );

      await db.exec('COMMIT');
      return { success: true, message: 'Withdrawal initiated successfully.', payoutId };

    } catch (error) {
      await db.exec('ROLLBACK');
      console.error('Error requesting withdrawal:', error);
      throw error;
    }
  }

  /**
   * Question 2: Failed Payout Recovery
   * If a payout is cancelled, rejected, or failed:
   * - Credit the amount back to withdrawable balance.
   * - Allow user to initiate another withdrawal (we do not enforce 24-hour block on failed ones? 
   *   Wait, the requirement says "Allow the user to initiate another withdrawal for that amount." 
   *   This implies we might need to reset the 24h timer or simply credit the balance. 
   *   For safety, we just credit the balance. If they need to withdraw immediately, 
   *   we should probably reset last_withdrawal_at, but resetting to NULL is simplest.)
   */
  static async handleFailedPayout(payoutId, newStatus) {
    const failedStatuses = ['cancelled', 'rejected', 'failed'];
    
    if (!failedStatuses.includes(newStatus)) {
      throw new Error('Status must be one of: cancelled, rejected, failed.');
    }

    const db = await getDb();
    await db.exec('BEGIN TRANSACTION');

    try {
      const payout = await db.get(
        `SELECT * FROM payouts WHERE id = ? AND type = 'withdrawal' AND status = 'initiated'`,
        [payoutId]
      );

      if (!payout) {
        await db.exec('ROLLBACK');
        return { success: false, message: 'Payout not found or not in initiated status.' };
      }

      // 1. Update payout status
      await db.run(
        'UPDATE payouts SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [newStatus, payoutId]
      );

      // 2. Credit the failed amount back to user's withdrawable balance
      // We also clear last_withdrawal_at to allow them to try again immediately 
      // per "Allow the user to initiate another withdrawal for that amount"
      await db.run(
        `UPDATE users 
         SET withdrawable_balance = withdrawable_balance + ?,
             last_withdrawal_at = NULL
         WHERE id = ?`,
        [payout.amount, payout.user_id]
      );

      await db.exec('COMMIT');
      return { success: true, message: `Payout marked as ${newStatus} and balance restored.` };

    } catch (error) {
      await db.exec('ROLLBACK');
      console.error('Error handling failed payout:', error);
      throw error;
    }
  }
}

module.exports = WithdrawalService;
