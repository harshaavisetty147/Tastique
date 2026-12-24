export type IndianState = 'Andhra Pradesh' | 'Telangana';

export type UserRole = 'customer' | 'restaurant_owner' | 'delivery_partner' | 'admin';

export type AppPage =
  | 'home'
  | 'restaurants'
  | 'restaurant-detail'
  | 'categories'
  | 'seasonal'
  | 'surprise'
  | 'offers'
  | 'cart'
  | 'checkout'
  | 'order-confirmation'
  | 'orders'
  | 'profile'
  | 'owner'
  | 'delivery'
  | 'admin';

export type IndianSeason = 'Summer' | 'Winter' | 'Rainy Season';

export type PaymentMethod =
  | 'COD'
  | 'UPI'
  | 'Google Pay'
  | 'PhonePe'
  | 'Paytm'
  | 'Debit Card'
  | 'Credit Card'
  | 'Card';

export type PaymentStatus =
  | 'Payment Pending'
  | 'Payment Successful'
  | 'Payment Failed'
  | 'Refund Processing'
  | 'Refund Completed';

export type OrderStatus =
  | 'Placed'
  | 'Accepted'
  | 'Preparing'
  | 'Ready for Pickup'
  | 'Picked Up'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export interface CityInfo {
  name: string;
  state: IndianState;
  lat: number;
  lng: number;
  defaultPin: string;
}

export interface SelectedLocation {
  city: string;
  state: IndianState;
  area: string;
  pinCode: string;
  lat: number;
  lng: number;
  label: string;
  source: 'preset' | 'gps' | 'search';
}

export interface UserProfile {
  uid: string;
  fullName: string;
  email?: string;
  phone?: string;
  role: UserRole;
  rewardPoints: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  area: string;
  landmark?: string;
  city: string;
  state: IndianState;
  pinCode: string;
  lat?: number;
  lng?: number;
  isDefault: boolean;
  createdAt?: unknown;
}

export interface FavouriteItem {
  id: string;
  userId: string;
  type: 'restaurant' | 'dish';
  targetId: string;
  name: string;
  subtitle?: string;
  imageUrl?: string;
  restaurantId?: string;
  createdAt?: unknown;
}

export interface PartnerRestaurant {
  id: string;
  ownerId: string;
  name: string;
  placeId?: string;
  address: string;
  area: string;
  city: string;
  state: IndianState;
  pinCode: string;
  lat: number;
  lng: number;
  phone?: string;
  cuisines: string[];
  openingHours?: string;
  isOpen: boolean;
  deliveryAvailable: boolean;
  deliveryRadiusKm: number;
  serviceablePinCodes?: string[];
  businessStatus?: 'OPERATIONAL' | 'TEMPORARILY_CLOSED' | 'PERMANENTLY_CLOSED';
  estimatedMinutes: number;
  description?: string;
  deliveryFeeInr?: number;
  packagingFeeInr?: number;
  offerText?: string;
  coverImageUrl?: string;
  verified: boolean;
  avgRating: number;
  reviewCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscoveredRestaurant {
  id: string;
  source: 'google_places' | 'partner';
  placeId?: string;
  name: string;
  address: string;
  area: string;
  city: string;
  state: IndianState;
  lat: number;
  lng: number;
  rating?: number;
  userRatingCount?: number;
  photoUrl?: string;
  photoUrls?: string[];
  isOpen?: boolean;
  openingHours?: string[];
  primaryType?: string;
  cuisines: string[];
  phone?: string;
  googleMapsUri?: string;
  estimatedMinutes?: number;
  distanceKm?: number;
  roadDistanceKm?: number | null;
  roadDurationMinutes?: number | null;
  distanceSource?: 'routes_api' | 'unavailable';
  businessStatus?: 'OPERATIONAL' | 'TEMPORARILY_CLOSED' | 'PERMANENTLY_CLOSED';
  deliveryAvailable: boolean;
  deliveryRadiusKm?: number;
  serviceablePinCodes?: string[];
  deliveryFeeInr?: number;
  packagingFeeInr?: number;
  offerText?: string;
  description?: string;
  verified: boolean;
  menuCount?: number;
  partnerData?: PartnerRestaurant;
}

export interface IndexedDish {
  item: MenuItem;
  restaurant: PartnerRestaurant;
  distanceKm: number;
  roadDistanceKm?: number | null;
  roadDurationMinutes?: number | null;
  distanceSource?: 'routes_api' | 'unavailable';
  withinDeliveryRadius: boolean;
}

export interface AddOnOption {
  name: string;
  priceInr: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  ownerId: string;
  name: string;
  category: string;
  cuisine?: string;
  description?: string;
  priceInr: number;
  isVeg: boolean;
  available: boolean;
  imageUrl?: string;
  spiceLevels?: string[];
  vegetables?: string[];
  addOns?: AddOnOption[];
  preparationOptions?: string[];
  orderCount: number;
  cartAddCount: number;
  avgRating: number;
  reviewCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomizationSelection {
  spiceLevel?: string;
  vegetables: string[];
  addOns: AddOnOption[];
  preparation: string[];
}

export interface CartItem {
  cartKey: string;
  restaurantId: string;
  restaurantName: string;
  restaurantOwnerId: string;
  restaurantAddress: string;
  restaurantLat: number;
  restaurantLng: number;
  deliveryRadiusKm: number;
  estimatedMinutes: number;
  deliveryFeeInr?: number;
  packagingFeeInr?: number;
  item: MenuItem;
  quantity: number;
  customization: CustomizationSelection;
  unitTotalInr: number;
}

export interface OrderLineItem {
  itemId: string;
  name: string;
  priceInr: number;
  unitTotalInr: number;
  quantity: number;
  isVeg: boolean;
  spiceLevel?: string;
  vegetables?: string[];
  addOns?: AddOnOption[];
  preparation?: string[];
  imageUrl?: string;
}

export interface OrderRecord {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  restaurantId: string;
  restaurantName: string;
  restaurantOwnerId: string;
  restaurantAddress?: string;
  restaurantLat?: number;
  restaurantLng?: number;
  deliveryPartnerId: string;
  deliveryPartnerName?: string;
  deliveryAddress: string;
  deliveryLandmark?: string;
  deliveryCity: string;
  deliveryArea?: string;
  deliveryPinCode?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  items: OrderLineItem[];
  subtotalInr: number;
  deliveryFeeInr: number;
  packagingFeeInr?: number;
  taxInr: number;
  discountInr: number;
  couponCode?: string;
  rewardPointsUsed: number;
  totalInr: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef?: string;
  razorpayOrderId?: string;
  orderStatus: OrderStatus;
  partnerLat?: number;
  partnerLng?: number;
  estimatedMinutes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  restaurantId: string;
  restaurantOwnerId: string;
  amountInr: number;
  method: PaymentMethod;
  status: PaymentStatus;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  failureReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryPartnerProfile {
  uid: string;
  fullName: string;
  phone: string;
  vehicleType: 'Bicycle' | 'Scooter' | 'Motorcycle';
  city: string;
  isOnline: boolean;
  currentLat?: number;
  currentLng?: number;
  completedDeliveries: number;
  totalEarningsInr: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReviewRecord {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  restaurantId: string;
  dishId?: string;
  tasteRating: number;
  qualityRating: number;
  packagingRating: number;
  deliveryRating: number;
  valueRating: number;
  overallRating: number;
  comment: string;
  photoUrl?: string;
  verifiedPurchase: boolean;
  createdAt?: unknown;
}

export interface CouponRecord {
  id: string;
  code: string;
  title: string;
  description?: string;
  discountType: 'flat' | 'percent' | 'free_delivery' | 'bogo';
  discountValue: number;
  minOrderInr: number;
  maxDiscountInr: number;
  active: boolean;
  restaurantId?: string;
  ownerId: string;
  createdAt?: unknown;
}
