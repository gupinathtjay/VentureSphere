import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { normalizeToPoisha } from '../../shared/currency.ts';
import type { CartItem, Product } from '../../shared/types.ts';
import { saveCart, saveWishlist, subscribeCart, subscribeWishlist } from '../services/firestoreService.ts';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';

interface CartContextValue {
  items: CartItem[];
  wishlistIds: string[];
  itemCount: number;
  subtotal: number;
  addToCart: (product: Product, quantity?: number) => Promise<void>;
  updateQuantity: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  toggleWishlist: (productId: string) => Promise<void>;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function normalizeCartItems(rawItems: CartItem[]): CartItem[] {
  return rawItems.map((item) => ({
    ...item,
    price: normalizeToPoisha(item.price, item.currency),
    currency: 'BDT',
  }));
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  useEffect(() => {
    if (!firebaseUser) {
      setItems([]);
      setWishlistIds([]);
      return;
    }
    const unsubCart = subscribeCart(firebaseUser.uid, (loaded) => {
      setItems(normalizeCartItems(loaded));
    });
    const unsubWish = subscribeWishlist(firebaseUser.uid, setWishlistIds);
    return () => {
      unsubCart();
      unsubWish();
    };
  }, [firebaseUser]);

  const addToCart = useCallback(
    async (product: Product, quantity = 1) => {
      if (product.stock <= 0 || product.status !== 'active') {
        showToast('This product is currently out of stock.', 'error');
        return;
      }

      const existing = items.find((i) => i.productId === product.id);
      const nextQty = Math.min(product.stock, (existing?.quantity || 0) + quantity);
      if (existing && existing.quantity >= product.stock) {
        showToast(`Maximum available stock (${product.stock}) reached in your cart.`, 'info');
        return;
      }

      const normalizedPrice = normalizeToPoisha(product.price, product.currency);
      const nextItems: CartItem[] = existing
        ? items.map((i) =>
            i.productId === product.id
              ? { ...i, quantity: nextQty, price: normalizedPrice, currency: 'BDT' }
              : i,
          )
        : [
            ...items,
            {
              productId: product.id,
              sellerId: product.sellerId,
              sellerName: product.sellerName,
              name: product.name,
              price: normalizedPrice,
              currency: 'BDT',
              quantity: nextQty,
              image: product.images[0] || '',
            },
          ];

      if (firebaseUser) {
        await saveCart(firebaseUser.uid, nextItems);
      } else {
        setItems(nextItems);
      }
      showToast(`Added ${product.name} to cart.`, 'success');
    },
    [firebaseUser, items, showToast],
  );

  const updateQuantity = useCallback(
    async (productId: string, quantity: number) => {
      const clampedQty = Math.min(100, Math.floor(quantity));
      const nextItems =
        clampedQty <= 0
          ? items.filter((i) => i.productId !== productId)
          : items.map((i) => (i.productId === productId ? { ...i, quantity: clampedQty } : i));
      if (firebaseUser) {
        await saveCart(firebaseUser.uid, nextItems);
      } else {
        setItems(nextItems);
      }
    },
    [firebaseUser, items],
  );

  const removeFromCart = useCallback(
    async (productId: string) => {
      const nextItems = items.filter((i) => i.productId !== productId);
      if (firebaseUser) {
        await saveCart(firebaseUser.uid, nextItems);
      } else {
        setItems(nextItems);
      }
    },
    [firebaseUser, items],
  );

  const clearCart = useCallback(async () => {
    if (firebaseUser) {
      await saveCart(firebaseUser.uid, []);
    } else {
      setItems([]);
    }
  }, [firebaseUser]);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!firebaseUser) {
        showToast('Sign in to save products to your wishlist.', 'info');
        return;
      }
      const exists = wishlistIds.includes(productId);
      const nextIds = exists
        ? wishlistIds.filter((id) => id !== productId)
        : [...wishlistIds, productId];
      await saveWishlist(firebaseUser.uid, nextIds);
      showToast(exists ? 'Removed from wishlist.' : 'Saved to wishlist.', 'success');
    },
    [firebaseUser, showToast, wishlistIds],
  );

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + normalizeToPoisha(item.price, item.currency) * item.quantity,
    0,
  );

  return (
    <CartContext.Provider
      value={{
        items,
        wishlistIds,
        itemCount,
        subtotal,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        toggleWishlist,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
