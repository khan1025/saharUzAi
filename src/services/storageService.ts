/**
 * StorageService Facade for Backward Compatibility
 * Delegates directly to the scalable relational Database engine and Service layer.
 */

import { db } from './database';
import {
  Category,
  Product,
  CartItem,
  DeliveryAddress,
  Customer,
  Order,
  OrderStatus,
  Language,
} from '../types';

export const StorageService = {
  getCategories(): Category[] {
    return db.getCategories();
  },

  saveCategories(categories: Category[]): void {
    // Handled by db engine
  },

  addCategory(category: Category): Category[] {
    db.insertCategory(category);
    return db.getCategories();
  },

  getProducts(): Product[] {
    return db.getProducts();
  },

  saveProducts(products: Product[]): void {
    // Handled by db engine
  },

  addProduct(product: Product): Product[] {
    db.insertProduct(product);
    return db.getProducts();
  },

  updateProduct(id: string, updates: Partial<Product>): Product[] {
    db.updateProduct(id, updates);
    return db.getProducts();
  },

  deleteProduct(id: string): Product[] {
    db.deleteProduct(id);
    return db.getProducts();
  },

  getCart(): CartItem[] {
    const custId = db.getSettings().activeCustomerId;
    return db.getCartItems(custId);
  },

  saveCart(cart: CartItem[]): void {
    // Handled by db cart functions
  },

  getFavorites(): string[] {
    const custId = db.getSettings().activeCustomerId;
    return db.getFavorites(custId);
  },

  saveFavorites(favorites: string[]): void {
    // Handled by db favorites functions
  },

  getCustomer(): Customer {
    const custId = db.getSettings().activeCustomerId;
    return db.getCustomerById(custId) || db.getCustomers()[0];
  },

  saveCustomer(customer: Customer): void {
    db.insertOrUpdateCustomer(customer);
  },

  getAddresses(): DeliveryAddress[] {
    const custId = db.getSettings().activeCustomerId;
    return db.getAddressesByCustomer(custId);
  },

  saveAddresses(addresses: DeliveryAddress[]): void {
    // Handled by db addresses
  },

  addAddress(address: DeliveryAddress): DeliveryAddress[] {
    const custId = db.getSettings().activeCustomerId;
    db.insertAddress({ ...address, customer_id: custId });
    return db.getAddressesByCustomer(custId);
  },

  updateAddress(id: string, updates: Partial<DeliveryAddress>): DeliveryAddress[] {
    db.updateAddress(id, updates);
    const custId = db.getSettings().activeCustomerId;
    return db.getAddressesByCustomer(custId);
  },

  deleteAddress(id: string): DeliveryAddress[] {
    db.deleteAddress(id);
    const custId = db.getSettings().activeCustomerId;
    return db.getAddressesByCustomer(custId);
  },

  getSelectedAddressId(): string {
    const custId = db.getSettings().activeCustomerId;
    const def = db.getAddressesByCustomer(custId).find((a) => a.is_default || a.isDefault);
    return def?.id || 'addr-1';
  },

  saveSelectedAddressId(id: string): void {
    const custId = db.getSettings().activeCustomerId;
    db.updateAddress(id, { is_default: true, isDefault: true });
  },

  getOrders(): Order[] {
    return db.getOrders();
  },

  saveOrders(orders: Order[]): void {
    // Handled by db
  },

  addOrder(order: Order): Order[] {
    return db.getOrders();
  },

  updateOrderStatus(orderId: string, status: OrderStatus, noteUz?: string, noteRu?: string): Order[] {
    db.updateOrderStatus(orderId, status, noteUz, noteRu);
    return db.getOrders();
  },

  getLanguage(): Language {
    return db.getSettings().language;
  },

  saveLanguage(lang: Language): void {
    db.setLanguage(lang);
  },

  resetAll(): void {
    db.resetToFactory();
  },
};
