const { getDb } = require('../db/database');
const { v4: uuidv4 } = require('uuid');

class AdvancePayoutService {
  /**
   * Process advance payouts for all eligible pending sales for a given user.
   * Business Rule 1:
   * - Every pending sale is eligible for an advance payout of 10% of its earnings.
   * - Once successfully transferred, it must never receive another advance payout.
   */
  static async processAdvancePayouts(userId) {
    const db = await getDb();
    
    // Begin transaction for safety (SQLite simulates this well enough)
    await db.exec('BEGIN TRANSACTION');

    try {
      // Find eligible pending sales
      const pendingSales = await db.all(
        `SELECT id, earning FROM sales 
         WHERE user_id = ? AND status = 'pending' AND is_advance_paid = 0`,
        [userId]
      );

      if (pendingSales.length === 0) {
        await db.exec('COMMIT');
        return { message: 'No eligible pending sales found for advance payout.', processed: 0 };
      }

      let totalAdvanceAmount = 0;

      for (const sale of pendingSales) {
        // Calculate 10% advance
        const advanceAmount = parseFloat((sale.earning * 0.10).toFixed(2));
        totalAdvanceAmount += advanceAmount;

        // 1. Mark sale as advance paid and record the amount
        await db.run(
          `UPDATE sales 
           SET is_advance_paid = 1, advance_payout_amount = ? 
           WHERE id = ?`,
          [advanceAmount, sale.id]
        );

        // 2. Create payout record for the advance
        const payoutId = uuidv4();
        await db.run(
          `INSERT INTO payouts (id, user_id, amount, status, type) 
           VALUES (?, ?, ?, 'completed', 'advance')`,
          [payoutId, userId, advanceAmount]
        );
      }

      // 3. Update user's withdrawable balance
      await db.run(
        `UPDATE users 
         SET withdrawable_balance = withdrawable_balance + ? 
         WHERE id = ?`,
        [totalAdvanceAmount, userId]
      );

      await db.exec('COMMIT');
      return { 
        message: 'Advance payout processed successfully.', 
        processed_sales_count: pendingSales.length,
        total_advance_paid: totalAdvanceAmount
      };

    } catch (error) {
      await db.exec('ROLLBACK');
      console.error('Error processing advance payouts:', error);
      throw new Error('Failed to process advance payouts');
    }
  }
}

module.exports = AdvancePayoutService;
