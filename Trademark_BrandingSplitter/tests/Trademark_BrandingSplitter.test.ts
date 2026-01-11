import { describe, expect, it, beforeEach } from 'vitest';
import { Cl } from '@stacks/transactions';

const accounts = simnet.getAccounts();
const deployer = accounts.get('deployer')!;
const partner1 = accounts.get('wallet_1')!;
const partner2 = accounts.get('wallet_2')!;
const customer = accounts.get('wallet_3')!;

describe('Trademark Co-Branding Splitter Tests', () => {
  
  beforeEach(() => {
    simnet.setEpoch('3.0');
  });

  describe('Partnership Creation', () => {
    it('should create a partnership with valid parameters', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(6000), // 60%
          Cl.uint(4000), // 40%
          Cl.stringAscii('Nike-Adidas-Collab')
        ],
        partner1
      );

      expect(result).toBeOk(Cl.uint(0));
    });

    it('should fail when percentages do not sum to 100%', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000), // 50%
          Cl.uint(3000), // 30% - only 80% total
          Cl.stringAscii('Invalid-Split')
        ],
        partner1
      );

      expect(result).toBeErr(Cl.uint(104)); // err-invalid-percentage
    });

    it('should fail when partners are the same', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner1), // Same as caller
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Self-Partnership')
        ],
        partner1
      );

      expect(result).toBeErr(Cl.uint(105)); // err-invalid-partner
    });

    it('should track partnership count for users', () => {
      // Create first partnership
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Partnership-1')
        ],
        partner1
      );

      // Check count
      const { result } = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-user-partnership-total-count',
        [Cl.principal(partner1)],
        partner1
      );

      expect(result).toBeUint(1);
    });
  });

  describe('Revenue Addition', () => {
    beforeEach(() => {
      // Create a partnership before each test
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(7000), // 70%
          Cl.uint(3000), // 30%
          Cl.stringAscii('Test-Partnership')
        ],
        partner1
      );
    });

    it('should add revenue and split correctly', () => {
      const amount = 10000;

      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [
          Cl.uint(0), // partnership-id
          Cl.uint(amount)
        ],
        customer
      );

      expect(result).toBeOk(Cl.bool(true));

      // Check partner 1 balance (70% of 10000 = 7000)
      const balance1 = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partner-balance',
        [Cl.uint(0), Cl.principal(partner1)],
        partner1
      );
      expect(balance1.result).toBeTuple({ balance: Cl.uint(7000) });

      // Check partner 2 balance (30% of 10000 = 3000)
      const balance2 = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partner-balance',
        [Cl.uint(0), Cl.principal(partner2)],
        partner2
      );
      expect(balance2.result).toBeTuple({ balance: Cl.uint(3000) });
    });

    it('should fail to add revenue to inactive partnership', () => {
      // Deactivate partnership
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'deactivate-partnership',
        [Cl.uint(0)],
        partner1
      );

      // Try to add revenue
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [
          Cl.uint(0),
          Cl.uint(5000)
        ],
        customer
      );

      expect(result).toBeErr(Cl.uint(108)); // err-partnership-inactive
    });

    it('should accumulate revenue from multiple transactions', () => {
      // Add revenue first time
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(5000)],
        customer
      );

      // Add revenue second time
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(3000)],
        customer
      );

      // Check total revenue (should be 8000)
      const partnership = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partnership',
        [Cl.uint(0)],
        partner1
      );

      const partnershipData = partnership.result.expectSome();
      expect(partnershipData).toHaveTupleProperty('total-revenue', Cl.uint(8000));
    });
  });

  describe('Withdrawal', () => {
    beforeEach(() => {
      // Create partnership
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Equal-Split')
        ],
        partner1
      );

      // Add revenue
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(10000)],
        customer
      );
    });

    it('should allow partner to withdraw earnings', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'withdraw-earnings',
        [Cl.uint(0)],
        partner1
      );

      expect(result).toBeOk(Cl.uint(5000)); // Withdrew 50% of 10000
    });

    it('should fail when non-partner tries to withdraw', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'withdraw-earnings',
        [Cl.uint(0)],
        customer
      );

      expect(result).toBeErr(Cl.uint(101)); // err-not-authorized
    });

    it('should fail when trying to withdraw with no balance', () => {
      // First withdrawal
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'withdraw-earnings',
        [Cl.uint(0)],
        partner1
      );

      // Try to withdraw again
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'withdraw-earnings',
        [Cl.uint(0)],
        partner1
      );

      expect(result).toBeErr(Cl.uint(110)); // err-no-balance
    });

    it('should reset balance to zero after withdrawal', () => {
      // Withdraw
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'withdraw-earnings',
        [Cl.uint(0)],
        partner1
      );

      // Check balance
      const balance = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partner-balance',
        [Cl.uint(0), Cl.principal(partner1)],
        partner1
      );

      expect(balance.result).toBeTuple({ balance: Cl.uint(0) });
    });
  });

  describe('Partnership Management', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Managed-Partnership')
        ],
        partner1
      );
    });

    it('should allow partner to deactivate partnership', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'deactivate-partnership',
        [Cl.uint(0)],
        partner1
      );

      expect(result).toBeOk(Cl.bool(true));

      // Verify partnership is inactive
      const partnership = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partnership',
        [Cl.uint(0)],
        partner1
      );

      const partnershipData = partnership.result.expectSome();
      expect(partnershipData).toHaveTupleProperty('is-active', Cl.bool(false));
    });

    it('should allow partner to reactivate partnership', () => {
      // Deactivate first
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'deactivate-partnership',
        [Cl.uint(0)],
        partner1
      );

      // Reactivate
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'reactivate-partnership',
        [Cl.uint(0)],
        partner1
      );

      expect(result).toBeOk(Cl.bool(true));
    });

    it('should fail when non-partner tries to deactivate', () => {
      const { result } = simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'deactivate-partnership',
        [Cl.uint(0)],
        customer
      );

      expect(result).toBeErr(Cl.uint(101)); // err-not-authorized
    });
  });

  describe('Read-Only Functions', () => {
    it('should retrieve partnership details', () => {
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(6000),
          Cl.uint(4000),
          Cl.stringAscii('Test-Details')
        ],
        partner1
      );

      const { result } = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partnership',
        [Cl.uint(0)],
        partner1
      );

      const partnershipData = result.expectSome();
      expect(partnershipData).toHaveTupleProperty('partner-1', Cl.principal(partner1));
      expect(partnershipData).toHaveTupleProperty('partner-2', Cl.principal(partner2));
      expect(partnershipData).toHaveTupleProperty('partner-1-percentage', Cl.uint(6000));
      expect(partnershipData).toHaveTupleProperty('partner-2-percentage', Cl.uint(4000));
    });

    it('should calculate pending balance correctly', () => {
      // Create partnership
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(7000),
          Cl.uint(3000),
          Cl.stringAscii('Pending-Test')
        ],
        partner1
      );

      // Add revenue
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(10000)],
        customer
      );

      // Check pending balance
      const { result } = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'calculate-pending-balance',
        [Cl.uint(0), Cl.principal(partner1)],
        partner1
      );

      expect(result).toBeOk(Cl.uint(7000)); // 70% of 10000
    });

    it('should return transaction count', () => {
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Transaction-Count')
        ],
        partner1
      );

      // Add multiple revenues
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(1000)],
        customer
      );
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(2000)],
        customer
      );

      const { result } = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partnership-total-transactions',
        [Cl.uint(0)],
        partner1
      );

      expect(result).toBeUint(2);
    });
  });

  describe('Complex Scenarios', () => {
    it('should handle multiple partnerships for the same user', () => {
      // Create first partnership
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Partnership-A')
        ],
        partner1
      );

      // Create second partnership
      const deployer2 = accounts.get('wallet_4')!;
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(deployer2),
          Cl.uint(6000),
          Cl.uint(4000),
          Cl.stringAscii('Partnership-B')
        ],
        partner1
      );

      // Check partnership count
      const { result } = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-user-partnership-total-count',
        [Cl.principal(partner1)],
        partner1
      );

      expect(result).toBeUint(2);
    });

    it('should handle withdrawal after partial revenue', () => {
      // Create partnership
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'create-partnership',
        [
          Cl.principal(partner2),
          Cl.uint(5000),
          Cl.uint(5000),
          Cl.stringAscii('Partial-Revenue')
        ],
        partner1
      );

      // Add initial revenue
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(10000)],
        customer
      );

      // Withdraw
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'withdraw-earnings',
        [Cl.uint(0)],
        partner1
      );

      // Add more revenue
      simnet.callPublicFn(
        'Trademark_BrandingSplitter',
        'add-revenue',
        [Cl.uint(0), Cl.uint(6000)],
        customer
      );

      // Check new balance
      const balance = simnet.callReadOnlyFn(
        'Trademark_BrandingSplitter',
        'get-partner-balance',
        [Cl.uint(0), Cl.principal(partner1)],
        partner1
      );

      expect(balance.result).toBeTuple({ balance: Cl.uint(3000) }); // 50% of 6000
    });
  });
});