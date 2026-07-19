const { getDb } = require('../db/database');
const { v4: uuidv4 } = require('uuid');

class ReconciliationService {
  /**
   * Reconcile a sale (Approve or Reject).
   * Business Rule 2:
   * - If Approved: Remaining payout = Earnings - Advance Paid
   * - If Rejected: Adjustment = -Advance Paid (User already received advance they were not entitled to)
   */
  static async reconcileSale(saleId, newStatus) {
    if (!['approved', 'rejected'].includes(newStatus)) {
      throw new Error("Invalid reconciliation status. Must be 'approved' or 'rejected'.");
    }

    const db = await getDb();
    
    await db.exec('BEGIN TRANSACTION');

    try {
      const sale = await db.get(
        'SELECT * FROM sales WHERE id = ? AND status = ?',
        [saleId, 'pending']
      );

      if (!sale) {
        await db.exec('ROLLBACK');
        return { success: false, message: 'Sale not found or not in pending status.' };
      }

      let balanceAdjustment = 0;
      let finalPayoutAmount = 0;

      if (newStatus === 'approved') {
        // Remaining payout = earning - advance_payout_amount
        finalPayoutAmount = sale.earning - sale.advance_payout_amount;
        balanceAdjustment = finalPayoutAmount;
      } else if (newStatus === 'rejected') {
        // Adjustment = -advance_payout_amount
        balanceAdjustment = -sale.advance_payout_amount;
      }

      // Update sale status
      await db.run(
        'UPDATE sales SET status = ? WHERE id = ?',
        [newStatus, saleId]
      );

      // Record final payout if approved
      if (newStatus === 'approved') {
        const payoutId = uuidv4();
        await db.run(
          `INSERT INTO payouts (id, user_id, amount, status, type) 
           VALUES (?, ?, ?, 'completed', 'final')`,
          [payoutId, sale.user_id, finalPayoutAmount] // Note: added 'final' type for clarity though requirement only said advance/withdrawal
        );
      }

      // Adjust user's balance
      if (balanceAdjustment !== 0) {
        await db.run(
          'UPDATE users SET withdrawable_balance = withdrawable_balance + ? WHERE id = ?',
          [balanceAdjustment, sale.user_id]
        );
      }

      await db.exec('COMMIT');

      return {
        success: true,
        message: `Sale reconciled as ${newStatus}`,
        adjustment: balanceAdjustment
      };

    } catch (error) {
      await db.exec('ROLLBACK');
      console.error('Error reconciling sale:', error);
      throw new Error('Failed to reconcile sale.');
    }
  }
}

module.exports = ReconciliationService;
