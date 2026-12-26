import { db } from './database';
import { Customer, DeliveryAddress, Order } from '../types';

export const customerService = {
  getAllCustomers(): Array<
    Customer & {
      ordersCount: number;
      totalSpent: number;
      addresses: DeliveryAddress[];
    }
  > {
    const customers = db.getCustomers().filter(
      (c) =>
        !c.id.includes('test') &&
        !c.id.includes('guest') &&
        !c.id.includes('unauth') &&
        !c.name.toLowerCase().includes('test') &&
        c.is_active !== false
    );
    const allOrders = db.getOrders();

    return customers.map((cust) => {
      const customerOrders = allOrders.filter((o) => o.customer_id === cust.id);
      const totalSpent = customerOrders.reduce((sum, o) => sum + (o.total || 0), 0);
      const addresses = db.getAddressesByCustomer(cust.id);

      return {
        ...cust,
        ordersCount: customerOrders.length,
        totalSpent,
        addresses,
      };
    });
  },

  getCustomerById(id: string): Customer | undefined {
    return db.getCustomerById(id);
  },

  getCustomerOrders(customerId: string): Order[] {
    return db.getOrdersByCustomer(customerId);
  },

  updateCustomerProfile(
    id: string,
    data: {
      name?: string;
      phone?: string;
      username?: string;
      language?: 'uz' | 'ru';
    }
  ): Customer {
    return db.insertOrUpdateCustomer({
      id,
      ...data,
    });
  },
};
