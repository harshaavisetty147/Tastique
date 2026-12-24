import { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signOut as firebaseSignOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, testConnection } from './firebase';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { DEFAULT_CITY, formatINR } from './data/regions';
import {
  ensureUserProfile,
  fetchUserProfile,
  incrementDishCartCount,
} from './services/firestoreService';
import { cartApi, ordersApi } from './services/apiClient';
import {
  AppPage,
  CartItem,
  CityInfo,
  CouponRecord,
  CustomizationSelection,
  DiscoveredRestaurant,
  MenuItem,
  OrderRecord,
  PartnerRestaurant,
  SelectedLocation,
  UserProfile,
} from './types';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { LocationModal } from './components/LocationModal';
import { AuthModal } from './components/AuthModal';
import { CustomizationModal } from './components/CustomizationModal';
import { CartDrawer } from './components/CartDrawer';
import { IntroAnimation, shouldShowIntro } from './components/IntroAnimation';
import { HomePage } from './pages/HomePage';
import { RestaurantsPage } from './pages/RestaurantsPage';
import { RestaurantDetailPage } from './pages/RestaurantDetailPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { SeasonalPage } from './pages/SeasonalPage';
import { SurpriseMealPage } from './pages/SurpriseMealPage';
import { OffersPage } from './pages/OffersPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { CustomerDashboard } from './pages/CustomerDashboard';
import { OwnerDashboard } from './pages/OwnerDashboard';
import { DeliveryDashboard } from './pages/DeliveryDashboard';
import { AdminDashboard } from './pages/AdminDashboard';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

const DEFAULT_LOCATION: SelectedLocation = {
  city: DEFAULT_CITY.name,
  state: DEFAULT_CITY.state,
  area: '',
  pinCode: DEFAULT_CITY.defaultPin,
  lat: DEFAULT_CITY.lat,
  lng: DEFAULT_CITY.lng,
  label: `${DEFAULT_CITY.name}, ${DEFAULT_CITY.state}`,
  source: 'preset',
};

function loadSavedLocation(): SelectedLocation {
  try {
    const raw = localStorage.getItem('tastique_location');
    if (raw) {
      const parsed = JSON.parse(raw) as SelectedLocation;
      if (parsed && typeof parsed.lat === 'number' && typeof parsed.lng === 'number' && parsed.city) {
        return parsed;
      }
    }
  } catch {
    // ignore invalid JSON
  }
  return DEFAULT_LOCATION;
}

function loadSavedCart(): CartItem[] {
  try {
    const raw = localStorage.getItem('tastique_cart');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore invalid JSON
  }
  return [];
}

export default function App() {
  const [page, setPage] = useState<AppPage>('home');
  const [location, setLocation] = useState<SelectedLocation>(loadSavedLocation);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRestaurant, setSelectedRestaurant] = useState<DiscoveredRestaurant | null>(null);
  const [highlightedDishId, setHighlightedDishId] = useState<string | undefined>(undefined);

  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [customizingRestaurant, setCustomizingRestaurant] = useState<DiscoveredRestaurant | null>(null);
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);

  const [cart, setCart] = useState<CartItem[]>(loadSavedCart);
  const cartRef = useRef<CartItem[]>(cart);
  const syncedUidRef = useRef<string | null>(null);
  const [directOrderItem, setDirectOrderItem] = useState<CartItem | null>(null);
  const [pendingDirectCheckout, setPendingDirectCheckout] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponRecord | null>(null);
  const [useRewards, setUseRewards] = useState(false);
  const [confirmedOrders, setConfirmedOrders] = useState<OrderRecord[]>([]);
  const [quotaReached, setQuotaReached] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState<boolean>(() => shouldShowIntro());

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    const handleQuota = () => setQuotaReached(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const prof = await ensureUserProfile(
            fbUser.uid,
            fbUser.displayName || fbUser.email?.split('@')[0] || 'Customer',
            fbUser.email || undefined,
            fbUser.phoneNumber || undefined
          );
          setUserProfile(prof);
        } catch {
          setUserProfile(null);
        }
      } else {
        setUserProfile(null);
        syncedUidRef.current = null;
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load and merge server-backed cart via GET /api/cart whenever a user signs in
  useEffect(() => {
    if (!userProfile?.uid) return;
    const uid = userProfile.uid;
    if (syncedUidRef.current === uid) return;
    syncedUidRef.current = uid;

    let cancelled = false;
    (async () => {
      try {
        const localGuest = loadSavedCart();
        const remote = await cartApi.get();
        const existingKeys = new Set(remote.items.map((x) => x.cartKey));

        // Push any guest-only items through POST /api/cart/add so backend re-prices from DB
        const toPush = localGuest.filter((g) => g.cartKey && !existingKeys.has(g.cartKey));
        let finalItems = remote.items;
        for (const g of toPush) {
          try {
            const added = await cartApi.add({
              restaurantId: g.restaurantId,
              itemId: g.item.id,
              quantity: g.quantity,
              customization: g.customization,
            });
            finalItems = added.items;
          } catch {
            // Skip stale/unavailable guest items silently
          }
        }
        if (!cancelled) {
          cartRef.current = finalItems;
          setCart(finalItems);
        }
      } catch (err) {
        console.error('Failed to sync cart via /api/cart:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userProfile?.uid]);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const fresh = await fetchUserProfile(auth.currentUser.uid);
    if (fresh) setUserProfile(fresh);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('tastique_location', JSON.stringify(location));
    } catch {
      // ignore storage errors
    }
  }, [location]);

  useEffect(() => {
    cartRef.current = cart;
    try {
      localStorage.setItem('tastique_cart', JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  const navigate = (next: AppPage) => {
    const protectedPages: AppPage[] = ['checkout', 'orders', 'profile', 'owner', 'delivery', 'admin'];
    if (protectedPages.includes(next) && !userProfile) {
      setAuthOpen(true);
      showToast('Please sign in to continue.');
      return;
    }
    if (next === 'owner' && userProfile?.role !== 'admin' && userProfile?.role !== 'restaurant_owner') {
      showToast('This portal is restricted to administrators.');
      return;
    }
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCity = (city: CityInfo) => {
    const nextLoc: SelectedLocation = {
      city: city.name,
      state: city.state,
      area: '',
      pinCode: city.defaultPin,
      lat: city.lat,
      lng: city.lng,
      label: `${city.name}, ${city.state}`,
      source: 'preset',
    };
    setLocation(nextLoc);
    showToast(`Location set to ${nextLoc.label}`);
  };

  const handleSearch = (q: string) => {
    setSearchQuery(q);
    setHighlightedDishId(undefined);
    setPage('restaurants');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRestaurant = (rest: DiscoveredRestaurant, highlightId?: string) => {
    setSelectedRestaurant(rest);
    setHighlightedDishId(highlightId);
    setPage('restaurant-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const buildCartKey = (restId: string, itemId: string, customization: CustomizationSelection) => {
    const custSignature = JSON.stringify({
      s: customization.spiceLevel || '',
      v: [...customization.vegetables].sort(),
      a: customization.addOns.map((x) => x.name).sort(),
      p: [...customization.preparation].sort(),
    });
    return `${restId}::${itemId}::${custSignature}`;
  };

  const syncUpsert = useCallback(
    (ci: CartItem, mode: 'add' | 'update' = 'add', deltaQty = 1) => {
      if (!userProfile?.uid) return;
      const op =
        mode === 'update'
          ? cartApi.update(ci.cartKey, { quantity: ci.quantity })
          : cartApi.add({
              restaurantId: ci.restaurantId,
              itemId: ci.item.id,
              quantity: deltaQty,
              customization: ci.customization,
            });
      op.then((res) => {
        if (Array.isArray(res.items)) {
          cartRef.current = res.items;
          setCart(res.items);
        }
      }).catch((err) => {
        console.error('Cart API sync error:', err);
      });
    },
    [userProfile?.uid]
  );

  const syncRemove = useCallback(
    (cartKey: string) => {
      if (!userProfile?.uid) return;
      cartApi
        .remove(cartKey)
        .then((res) => {
          if (Array.isArray(res.items)) {
            cartRef.current = res.items;
            setCart(res.items);
          }
        })
        .catch((err) => {
          console.error('Cart remove API error:', err);
        });
    },
    [userProfile?.uid]
  );

  const mergeIntoCartList = (
    list: CartItem[],
    rest: {
      id: string;
      name: string;
      ownerId: string;
      address: string;
      lat: number;
      lng: number;
      deliveryRadiusKm: number;
      estimatedMinutes: number;
      deliveryFeeInr?: number;
      packagingFeeInr?: number;
    },
    item: MenuItem,
    quantity: number,
    customization: CustomizationSelection,
    unitTotalInr: number
  ): { next: CartItem[]; upserted: CartItem } => {
    const cartKey = buildCartKey(rest.id, item.id, customization);
    const idx = list.findIndex((c) => c.cartKey === cartKey);
    if (idx >= 0) {
      const updatedItem: CartItem = {
        ...list[idx],
        quantity: Math.min(50, list[idx].quantity + quantity),
      };
      const next = [...list];
      next[idx] = updatedItem;
      return { next, upserted: updatedItem };
    }
    const created: CartItem = {
      cartKey,
      restaurantId: rest.id,
      restaurantName: rest.name,
      restaurantOwnerId: rest.ownerId,
      restaurantAddress: rest.address,
      restaurantLat: rest.lat,
      restaurantLng: rest.lng,
      deliveryRadiusKm: rest.deliveryRadiusKm,
      estimatedMinutes: rest.estimatedMinutes,
      ...(typeof rest.deliveryFeeInr === 'number' ? { deliveryFeeInr: rest.deliveryFeeInr } : {}),
      ...(typeof rest.packagingFeeInr === 'number' ? { packagingFeeInr: rest.packagingFeeInr } : {}),
      item,
      quantity: Math.min(50, Math.max(1, quantity)),
      customization,
      unitTotalInr,
    };
    return { next: [...list, created], upserted: created };
  };

  const handleAddToCart = (
    rest: {
      id: string;
      name: string;
      ownerId: string;
      address: string;
      lat: number;
      lng: number;
      deliveryRadiusKm: number;
      estimatedMinutes: number;
      deliveryFeeInr?: number;
      packagingFeeInr?: number;
    },
    item: MenuItem,
    quantity: number,
    customization: CustomizationSelection,
    unitTotalInr: number
  ) => {
    const { next, upserted } = mergeIntoCartList(
      cartRef.current,
      rest,
      item,
      quantity,
      customization,
      unitTotalInr
    );
    cartRef.current = next;
    setCart(next);
    syncUpsert(upserted, 'add', quantity);

    if (userProfile) {
      incrementDishCartCount(rest.id, item.id);
    }
    showToast('Item Added to Cart Successfully');
  };

  const handleDirectAddDish = (rest: DiscoveredRestaurant, item: MenuItem) => {
    handleAddDishWithQty(rest, item, 1);
  };

  const handleAddDishWithQty = (rest: DiscoveredRestaurant, item: MenuItem, quantity: number) => {
    const qty = Math.min(20, Math.max(1, Math.round(quantity)));
    handleAddToCart(
      {
        id: rest.id,
        name: rest.name,
        ownerId: rest.partnerData?.ownerId || '',
        address: rest.address,
        lat: rest.lat,
        lng: rest.lng,
        deliveryRadiusKm: rest.deliveryRadiusKm || 15,
        estimatedMinutes: rest.estimatedMinutes || 35,
        deliveryFeeInr: rest.deliveryFeeInr ?? rest.partnerData?.deliveryFeeInr,
        packagingFeeInr: rest.packagingFeeInr ?? rest.partnerData?.packagingFeeInr,
      },
      item,
      qty,
      { vegetables: [], addOns: [], preparation: [] },
      item.priceInr
    );
  };

  const handleOrderNow = (rest: DiscoveredRestaurant, item: MenuItem, quantity: number) => {
    const qty = Math.min(20, Math.max(1, Math.round(quantity)));
    const emptyCust: CustomizationSelection = { vegetables: [], addOns: [], preparation: [] };
    const directItem: CartItem = {
      cartKey: buildCartKey(rest.id, item.id, emptyCust),
      restaurantId: rest.id,
      restaurantName: rest.name,
      restaurantOwnerId: rest.partnerData?.ownerId || '',
      restaurantAddress: rest.address,
      restaurantLat: rest.lat,
      restaurantLng: rest.lng,
      deliveryRadiusKm: rest.deliveryRadiusKm || 15,
      estimatedMinutes: rest.estimatedMinutes || 35,
      ...(typeof (rest.deliveryFeeInr ?? rest.partnerData?.deliveryFeeInr) === 'number'
        ? { deliveryFeeInr: rest.deliveryFeeInr ?? rest.partnerData?.deliveryFeeInr }
        : {}),
      ...(typeof (rest.packagingFeeInr ?? rest.partnerData?.packagingFeeInr) === 'number'
        ? { packagingFeeInr: rest.packagingFeeInr ?? rest.partnerData?.packagingFeeInr }
        : {}),
      item,
      quantity: qty,
      customization: emptyCust,
      unitTotalInr: item.priceInr,
    };
    setDirectOrderItem(directItem);
    if (!userProfile) {
      setPendingDirectCheckout(true);
      setAuthOpen(true);
      showToast('Please sign in to place your order.');
      return;
    }
    // Create authoritative single-item checkout session via POST /api/orders/checkout
    setPage('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    ordersApi
      .checkout({
        mode: 'direct',
        directItem: {
          restaurantId: rest.id,
          itemId: item.id,
          quantity: qty,
          customization: emptyCust,
        },
        deliveryLat: location.lat,
        deliveryLng: location.lng,
      })
      .then((session) => {
        const srvItem = session.groups[0]?.items[0];
        if (srvItem) setDirectOrderItem(srvItem);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Could not verify live item price.');
      });
  };

  const handleUpdateCartQty = (cartKey: string, delta: number) => {
    const current = cartRef.current;
    const target = current.find((c) => c.cartKey === cartKey);
    if (!target) return;
    const newQty = Math.min(50, target.quantity + delta);
    if (newQty <= 0) {
      const next = current.filter((c) => c.cartKey !== cartKey);
      cartRef.current = next;
      setCart(next);
      syncRemove(cartKey);
      return;
    }
    const updated = { ...target, quantity: newQty };
    const next = current.map((c) => (c.cartKey === cartKey ? updated : c));
    cartRef.current = next;
    setCart(next);
    syncUpsert(updated, 'update', delta);
  };

  const handleRemoveCartItem = (cartKey: string) => {
    const next = cartRef.current.filter((c) => c.cartKey !== cartKey);
    cartRef.current = next;
    setCart(next);
    syncRemove(cartKey);
  };

  const handleUpdateDishQty = (restaurantId: string, itemId: string, delta: number) => {
    const matches = cartRef.current.filter(
      (c) => c.restaurantId === restaurantId && c.item.id === itemId
    );
    if (matches.length === 0) return;
    // Prefer standard (un-customized) entry when updating inline from dish cards
    const standard = matches.find(
      (m) =>
        !m.customization.spiceLevel &&
        m.customization.vegetables.length === 0 &&
        m.customization.addOns.length === 0 &&
        m.customization.preparation.length === 0
    );
    const chosen = standard || matches[matches.length - 1];
    handleUpdateCartQty(chosen.cartKey, delta);
  };

  const handleSaveEditedCartItem = (
    oldCartKey: string,
    item: MenuItem,
    quantity: number,
    customization: CustomizationSelection,
    unitTotalInr: number
  ) => {
    const current = cartRef.current;
    const original = current.find((c) => c.cartKey === oldCartKey);
    if (!original) return;
    const newKey = buildCartKey(original.restaurantId, item.id, customization);
    const withoutOld = current.filter((c) => c.cartKey !== oldCartKey);
    const existingIdx = withoutOld.findIndex((c) => c.cartKey === newKey);
    let next: CartItem[];
    let upserted: CartItem;
    const clampedQty = Math.min(50, Math.max(1, quantity));
    if (existingIdx >= 0) {
      upserted = {
        ...withoutOld[existingIdx],
        quantity: Math.min(50, withoutOld[existingIdx].quantity + clampedQty),
      };
      next = [...withoutOld];
      next[existingIdx] = upserted;
    } else {
      upserted = {
        ...original,
        cartKey: newKey,
        quantity: clampedQty,
        customization,
        unitTotalInr,
      };
      next = [...withoutOld, upserted];
    }
    cartRef.current = next;
    setCart(next);
    if (newKey !== oldCartKey) {
      if (userProfile?.uid) {
        const persistMode = existingIdx >= 0 ? 'update' : 'add';
        cartApi
          .remove(oldCartKey)
          .catch((err) => console.error('Cart remove API error:', err))
          .finally(() => {
            syncUpsert(upserted, persistMode, clampedQty);
          });
      }
    } else {
      syncUpsert(upserted, 'update', clampedQty);
    }
    showToast(`Updated ${item.name} customization.`);
  };

  const handleAddFromWheel = (restaurant: PartnerRestaurant, item: MenuItem) => {
    handleAddToCart(
      {
        id: restaurant.id,
        name: restaurant.name,
        ownerId: restaurant.ownerId,
        address: restaurant.address,
        lat: restaurant.lat,
        lng: restaurant.lng,
        deliveryRadiusKm: restaurant.deliveryRadiusKm,
        estimatedMinutes: restaurant.estimatedMinutes,
        deliveryFeeInr: restaurant.deliveryFeeInr,
        packagingFeeInr: restaurant.packagingFeeInr,
      },
      item,
      1,
      { vegetables: [], addOns: [], preparation: [] },
      item.priceInr
    );
    navigate('cart');
  };

  const handleReorder = async (order: OrderRecord) => {
    let restMeta = {
      id: order.restaurantId,
      name: order.restaurantName,
      ownerId: order.restaurantOwnerId,
      address: order.restaurantAddress || order.deliveryCity,
      lat: order.restaurantLat ?? location.lat,
      lng: order.restaurantLng ?? location.lng,
      deliveryRadiusKm: 15,
      estimatedMinutes: order.estimatedMinutes || 35,
      deliveryFeeInr: order.deliveryFeeInr,
      packagingFeeInr: order.packagingFeeInr,
    };

    try {
      const restSnap = await getDoc(doc(db, 'restaurants', order.restaurantId));
      if (restSnap.exists()) {
        const r = restSnap.data() as PartnerRestaurant;
        restMeta = {
          id: restSnap.id,
          name: r.name || restMeta.name,
          ownerId: r.ownerId || restMeta.ownerId,
          address: r.address || restMeta.address,
          lat: typeof r.lat === 'number' ? r.lat : restMeta.lat,
          lng: typeof r.lng === 'number' ? r.lng : restMeta.lng,
          deliveryRadiusKm: r.deliveryRadiusKm || 15,
          estimatedMinutes: r.estimatedMinutes || 35,
          deliveryFeeInr: r.deliveryFeeInr ?? restMeta.deliveryFeeInr,
          packagingFeeInr: r.packagingFeeInr ?? restMeta.packagingFeeInr,
        };
      }
    } catch {
      // Fall back to order's stored restaurant snapshot
    }

    if (!order.items || order.items.length === 0) {
      showToast('No items found to reorder.');
      return;
    }

    let next = cartRef.current;
    const toUpsert = new Map<string, CartItem>();
    const addedQtyByKey = new Map<string, number>();
    for (const line of order.items) {
      const customization: CustomizationSelection = {
        ...(line.spiceLevel ? { spiceLevel: line.spiceLevel } : {}),
        vegetables: line.vegetables || [],
        addOns: line.addOns || [],
        preparation: line.preparation || [],
      };
      const item: MenuItem = {
        id: line.itemId,
        restaurantId: restMeta.id,
        ownerId: restMeta.ownerId,
        name: line.name,
        category: 'Ordered Again',
        priceInr: line.priceInr,
        isVeg: line.isVeg,
        available: true,
        ...(line.imageUrl ? { imageUrl: line.imageUrl } : {}),
        orderCount: 0,
        cartAddCount: 0,
        avgRating: 0,
        reviewCount: 0,
      };
      const lineQty = Math.max(1, line.quantity);
      const merged = mergeIntoCartList(
        next,
        restMeta,
        item,
        lineQty,
        customization,
        line.unitTotalInr || line.priceInr
      );
      next = merged.next;
      toUpsert.set(merged.upserted.cartKey, merged.upserted);
      addedQtyByKey.set(
        merged.upserted.cartKey,
        (addedQtyByKey.get(merged.upserted.cartKey) || 0) + lineQty
      );
    }

    cartRef.current = next;
    setCart(next);
    for (const ci of toUpsert.values()) {
      syncUpsert(ci, 'add', addedQtyByKey.get(ci.cartKey) || ci.quantity);
    }
    showToast('Item Added to Cart Successfully');
    navigate('cart');
  };

  const handleClearCart = () => {
    cartRef.current = [];
    setCart([]);
    setAppliedCoupon(null);
    setUseRewards(false);
    try {
      localStorage.removeItem('tastique_cart');
    } catch {
      // ignore storage errors
    }
    if (userProfile?.uid) {
      cartApi.clear().catch((err) => {
        console.error('Could not clear database cart via /api/cart/clear:', err);
      });
    }
  };

  const handleSignOut = async () => {
    await firebaseSignOut(auth);
    setUserProfile(null);
    syncedUidRef.current = null;
    if (['checkout', 'orders', 'profile', 'owner', 'delivery', 'admin'].includes(page)) {
      setPage('home');
    }
    showToast('Signed out.');
  };

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const cartSubtotal = cart.reduce((s, c) => s + c.unitTotalInr * c.quantity, 0);
  const cartRestaurantIds = Array.from(new Set(cart.map((c) => c.restaurantId)));
  const cartRestaurantLabel =
    cartRestaurantIds.length === 1
      ? cart[0]?.restaurantName || '1 restaurant'
      : `${cartRestaurantIds.length} restaurants`;
  const showStickyCartBar =
    authReady &&
    cartCount > 0 &&
    ['home', 'restaurants', 'restaurant-detail', 'categories', 'seasonal', 'surprise'].includes(page);

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
      {showIntro && <IntroAnimation onComplete={() => setShowIntro(false)} />}
      <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#2B1E16]">
        {quotaReached && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        <Navbar
          currentPage={page}
          onNavigate={navigate}
          location={location}
          onOpenLocation={() => setLocationOpen(true)}
          cartCount={cartCount}
          onOpenCart={() => navigate('cart')}
          user={userProfile}
          onOpenAuth={() => setAuthOpen(true)}
          onSignOut={handleSignOut}
        />

        <main className={`flex-1 ${showStickyCartBar ? 'pb-24' : ''}`}>
          {!authReady && (
            <div className="py-16 text-center text-sm text-[#6E5646]">Loading TASTIQUE...</div>
          )}

          {authReady && page === 'home' && (
            <HomePage
              location={location}
              cart={cart}
              user={userProfile}
              onOpenAuth={() => setAuthOpen(true)}
              onOpenLocation={() => setLocationOpen(true)}
              onSelectCity={handleSelectCity}
              onSearch={handleSearch}
              onNavigate={navigate}
              onOpenRestaurant={handleOpenRestaurant}
              onDirectAddDish={handleDirectAddDish}
              onOrderNow={handleOrderNow}
              onCustomizeDish={(rest, item) => {
                setCustomizingRestaurant(rest);
                setCustomizingItem(item);
              }}
              onUpdateDishQty={handleUpdateDishQty}
            />
          )}

          {authReady && page === 'restaurants' && (
            <RestaurantsPage
              location={location}
              initialQuery={searchQuery}
              cart={cart}
              user={userProfile}
              onOpenAuth={() => setAuthOpen(true)}
              onOpenLocation={() => setLocationOpen(true)}
              onSelectLocationCity={(loc) => setLocation(loc)}
              onOpenRestaurant={handleOpenRestaurant}
              onQuickAddDish={(rest, item) => {
                setCustomizingRestaurant(rest);
                setCustomizingItem(item);
              }}
              onDirectAddDish={handleDirectAddDish}
              onUpdateDishQty={handleUpdateDishQty}
              onOrderNow={handleOrderNow}
            />
          )}

          {authReady && page === 'restaurant-detail' && selectedRestaurant && (
            <RestaurantDetailPage
              restaurant={selectedRestaurant}
              highlightedDishId={highlightedDishId}
              location={location}
              cart={cart}
              user={userProfile}
              onBack={() => setPage('restaurants')}
              onSelectDish={(item) => {
                setCustomizingRestaurant(selectedRestaurant);
                setCustomizingItem(item);
              }}
              onDirectAddDish={(item) => handleDirectAddDish(selectedRestaurant, item)}
              onAddDishWithQty={(item, qty) => handleAddDishWithQty(selectedRestaurant, item, qty)}
              onUpdateDishQty={(itemId, delta) => handleUpdateDishQty(selectedRestaurant.id, itemId, delta)}
              onOrderNow={(item, qty) => handleOrderNow(selectedRestaurant, item, qty)}
              onOpenCart={() => navigate('cart')}
              onRequireAuth={() => setAuthOpen(true)}
            />
          )}

          {authReady && page === 'categories' && (
            <CategoriesPage
              location={location}
              cart={cart}
              onSearchDish={handleSearch}
              onDirectAddDish={handleDirectAddDish}
              onOrderNow={handleOrderNow}
              onCustomizeDish={(rest, item) => {
                setCustomizingRestaurant(rest);
                setCustomizingItem(item);
              }}
              onUpdateDishQty={handleUpdateDishQty}
            />
          )}

          {authReady && page === 'seasonal' && (
            <SeasonalPage
              location={location}
              cart={cart}
              onSearchDish={handleSearch}
              onDirectAddDish={handleDirectAddDish}
              onOrderNow={handleOrderNow}
              onCustomizeDish={(rest, item) => {
                setCustomizingRestaurant(rest);
                setCustomizingItem(item);
              }}
              onUpdateDishQty={handleUpdateDishQty}
            />
          )}

          {authReady && page === 'surprise' && (
            <SurpriseMealPage
              location={location}
              user={userProfile}
              onOpenAuth={() => setAuthOpen(true)}
              onSelectLocationCity={(loc) => setLocation(loc)}
              onAddVerifiedDish={handleAddFromWheel}
              onOrderNowVerifiedDish={(restaurant, item) => {
                handleOrderNow(
                  {
                    id: restaurant.id,
                    source: 'partner',
                    placeId: restaurant.placeId,
                    name: restaurant.name,
                    address: restaurant.address,
                    area: restaurant.area,
                    city: restaurant.city,
                    state: restaurant.state,
                    lat: restaurant.lat,
                    lng: restaurant.lng,
                    rating: restaurant.avgRating || undefined,
                    userRatingCount: restaurant.reviewCount || undefined,
                    photoUrl: restaurant.coverImageUrl,
                    isOpen: restaurant.isOpen,
                    cuisines: restaurant.cuisines,
                    estimatedMinutes: restaurant.estimatedMinutes,
                    deliveryAvailable: restaurant.deliveryAvailable,
                    deliveryRadiusKm: restaurant.deliveryRadiusKm,
                    deliveryFeeInr: restaurant.deliveryFeeInr,
                    packagingFeeInr: restaurant.packagingFeeInr,
                    offerText: restaurant.offerText,
                    verified: restaurant.verified,
                    partnerData: restaurant,
                  },
                  item,
                  1
                );
              }}
            />
          )}

          {authReady && page === 'offers' && <OffersPage user={userProfile} />}

          {authReady && page === 'cart' && (
            <CartPage
              items={cart}
              user={userProfile}
              location={location}
              appliedCoupon={appliedCoupon}
              useRewards={useRewards}
              onApplyCoupon={setAppliedCoupon}
              onToggleRewards={setUseRewards}
              onUpdateQty={handleUpdateCartQty}
              onEditItem={(ci) => setEditingCartItem(ci)}
              onRemove={handleRemoveCartItem}
              onClearCart={handleClearCart}
              onContinueShopping={() => navigate('restaurants')}
              onProceedCheckout={() => {
                setDirectOrderItem(null);
                navigate('checkout');
              }}
            />
          )}

          {authReady && page === 'checkout' && !userProfile && (
            <div className="py-20 text-center text-sm text-[#6E5646]">
              Preparing your checkout...
            </div>
          )}

          {authReady && page === 'checkout' && userProfile && (
            <CheckoutPage
              items={cart}
              directOrderItem={directOrderItem}
              user={userProfile}
              location={location}
              appliedCoupon={appliedCoupon}
              useRewards={useRewards}
              onBackToCart={() => {
                setDirectOrderItem(null);
                navigate('cart');
              }}
              onClearCart={handleClearCart}
              onUpdateDirectQty={(delta) =>
                setDirectOrderItem((prev) =>
                  prev ? { ...prev, quantity: Math.min(20, Math.max(1, prev.quantity + delta)) } : null
                )
              }
              onCancelDirectOrder={() => {
                setDirectOrderItem(null);
                setPage(selectedRestaurant ? 'restaurant-detail' : 'restaurants');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOrderConfirmed={(orders) => {
                setDirectOrderItem(null);
                setConfirmedOrders(orders);
                setPage('order-confirmation');
                window.scrollTo({ top: 0, behavior: 'smooth' });
                showToast(`Placed ${orders.length} order${orders.length === 1 ? '' : 's'} successfully!`);
              }}
            />
          )}

          {authReady && page === 'order-confirmation' && (
            <OrderConfirmationPage
              orders={confirmedOrders}
              onTrackOrder={() => navigate('orders')}
              onViewOrderDetails={() => navigate('orders')}
              onContinueShopping={() => navigate('restaurants')}
            />
          )}

          {authReady && (page === 'orders' || page === 'profile') && userProfile && (
            <CustomerDashboard
              user={userProfile}
              initialTab={page === 'orders' ? 'orders' : 'profile'}
              onUserUpdated={refreshProfile}
              onRequireAuth={() => setAuthOpen(true)}
              onReorder={handleReorder}
            />
          )}

          {authReady && page === 'owner' && userProfile && (
            <OwnerDashboard user={userProfile} onUserUpdated={refreshProfile} />
          )}

          {authReady && page === 'delivery' && userProfile && (
            <DeliveryDashboard user={userProfile} onUserUpdated={refreshProfile} />
          )}

          {authReady && page === 'admin' && userProfile && (
            <AdminDashboard
              user={userProfile}
              onOpenPartnerManager={() => navigate('owner')}
            />
          )}
        </main>

        <Footer onNavigate={navigate} />

        {/* Modals & Drawers */}
        <LocationModal
          open={locationOpen}
          current={location}
          onSelect={(loc) => {
            setLocation(loc);
            showToast(`Location set to ${loc.label}`);
          }}
          onClose={() => setLocationOpen(false)}
        />

        <AuthModal
          open={authOpen}
          onClose={() => {
            setAuthOpen(false);
            setPendingDirectCheckout(false);
          }}
          onSuccess={() => {
            refreshProfile();
            if (pendingDirectCheckout && directOrderItem) {
              setPendingDirectCheckout(false);
              setPage('checkout');
              window.scrollTo({ top: 0, behavior: 'smooth' });
              showToast('Signed in! Ready to place your order.');
            } else {
              showToast('Welcome to TASTIQUE!');
            }
          }}
        />

        <CustomizationModal
          item={editingCartItem ? editingCartItem.item : customizingItem}
          restaurantName={
            editingCartItem
              ? editingCartItem.restaurantName
              : customizingRestaurant?.name || selectedRestaurant?.name || ''
          }
          mode={editingCartItem ? 'edit' : 'add'}
          initialQuantity={editingCartItem ? editingCartItem.quantity : 1}
          initialCustomization={editingCartItem ? editingCartItem.customization : undefined}
          onClose={() => {
            setEditingCartItem(null);
            setCustomizingItem(null);
            setCustomizingRestaurant(null);
          }}
          onAdd={(item, qty, customization, unitTotal) => {
            if (editingCartItem) {
              handleSaveEditedCartItem(editingCartItem.cartKey, item, qty, customization, unitTotal);
              setEditingCartItem(null);
              return;
            }
            const targetRest = customizingRestaurant || selectedRestaurant;
            if (!targetRest) return;
            handleAddToCart(
              {
                id: targetRest.id,
                name: targetRest.name,
                ownerId: targetRest.partnerData?.ownerId || '',
                address: targetRest.address,
                lat: targetRest.lat,
                lng: targetRest.lng,
                deliveryRadiusKm: targetRest.deliveryRadiusKm || 15,
                estimatedMinutes: targetRest.estimatedMinutes || 35,
                deliveryFeeInr: targetRest.deliveryFeeInr ?? targetRest.partnerData?.deliveryFeeInr,
                packagingFeeInr: targetRest.packagingFeeInr ?? targetRest.partnerData?.packagingFeeInr,
              },
              item,
              qty,
              customization,
              unitTotal
            );
          }}
        />

        <CartDrawer
          open={cartOpen}
          items={cart}
          location={location}
          onClose={() => setCartOpen(false)}
          onUpdateQty={handleUpdateCartQty}
          onEditItem={(ci) => {
            setCartOpen(false);
            setEditingCartItem(ci);
          }}
          onRemove={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onOpenCartPage={() => {
            setCartOpen(false);
            navigate('cart');
          }}
          onProceedCheckout={() => {
            setDirectOrderItem(null);
            setCartOpen(false);
            navigate('checkout');
          }}
        />

        {showStickyCartBar && (
          <div className="fixed bottom-0 inset-x-0 z-40 bg-[#133827] text-[#FAF7F2] border-t border-[#B88B3B]/40 shadow-[0_-6px_24px_rgba(0,0,0,0.2)]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#D96B16] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4 text-white" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold tabular-nums leading-tight">
                    {cartCount} {cartCount === 1 ? 'item' : 'items'} in cart · {formatINR(cartSubtotal)}
                  </p>
                  <p className="text-[11px] text-[#DDD5C9] truncate">
                    From {cartRestaurantLabel}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => navigate('cart')}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg border border-[#FAF7F2]/40 hover:bg-white/10 text-[#FAF7F2] text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap"
                >
                  View Cart
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDirectOrderItem(null);
                    navigate('checkout');
                  }}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#D96B16] hover:bg-[#B9550D] text-white text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                >
                  Proceed to Payment &amp; Place Order
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div
            className={`fixed right-5 z-50 bg-[#133827] text-[#FAF7F2] text-xs font-medium px-4 py-3 rounded-xl shadow-xl border border-[#B88B3B]/40 animate-fade-in flex items-center gap-3 ${
              showStickyCartBar ? 'bottom-24 sm:bottom-20' : 'bottom-5'
            }`}
          >
            <span>{toast}</span>
            {toast === 'Item Added to Cart Successfully' && (
              <div className="flex items-center gap-2 pl-2 border-l border-[#FAF7F2]/25">
                <button
                  type="button"
                  onClick={() => {
                    setToast(null);
                    navigate('cart');
                  }}
                  className="underline font-bold text-[#F5D99B] hover:text-white cursor-pointer whitespace-nowrap"
                >
                  View Cart
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToast(null);
                    setDirectOrderItem(null);
                    navigate('checkout');
                  }}
                  className="px-2.5 py-1 rounded-md bg-[#D96B16] hover:bg-[#B9550D] text-white font-bold cursor-pointer whitespace-nowrap"
                >
                  Pay &amp; Order
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </APIProvider>
  );
}
