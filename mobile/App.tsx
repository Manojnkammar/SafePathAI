import LiveMap, { NearbyPlace, PlannedRoute, refreshLiveMapStyles, RouteSummary } from './LiveMap';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import {
  Ambulance,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Bike,
  Bookmark,
  Bus,
  Car,
  Check,
  ChevronRight,
  ClipboardList,
  Clock3,
  ChevronDown,
  Construction,
  Cross,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Fuel,
  Hospital,
  House,
  Info,
  Landmark,
  Leaf,
  LockKeyhole,
  LogOut,
  Mail,
  Map,
  MapPin,
  Navigation,
  Phone,
  Plug,
  Plus,
  Radio,
  Search,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Signal,
  Siren,
  Star,
  Trash2,
  TriangleAlert,
  Utensils,
  UserRound,
  Wifi,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { applyColorScheme, C, ELEVATION, FONT, RADIUS, SPACE, TYPE, type ThemeMode } from './src/constants/theme';
import type { Screen } from './src/navigation/routes';
import {
  addNearbyBluetoothListener,
  nearbyBluetooth,
  requestNearbyBluetoothPermissions,
  type BlePeerConnection,
  type BleReceivedMessage,
  type NearbyBlePeer,
} from './src/services/nearbyBluetooth';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  ImageBackground,
  Linking,
  Modal,
  PanResponder,
  Platform,
  PermissionsAndroid,
  Pressable,
  RefreshControl,
  SafeAreaView,
  Share,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafePathSms } from './modules/safepath-sms';

/* ───────────────────────── Theme ───────────────────────── */
type UiIcon = React.ComponentType<{ color?: string; size?: number; strokeWidth?: number }>;
const UI_ICONS: Record<string, UiIcon> = {
  '🛡️': ShieldCheck,
  '🔒': LockKeyhole,
  '✉': Mail,
  '☺': UserRound,
  '📞': Phone,
  '🔔': Bell,
  '🚘': Car,
  '🚗': Car,
  '🏍️': Bike,
  '🚌': Bus,
  '🔌': Plug,
  '🆘': Siren,
  '🧭': Navigation,
  '🗒️': ClipboardList,
  '⚙️': Settings,
  '📶': Signal,
  '🛜': Wifi,
  '📍': MapPin,
  '👤': UserRound,
  '🏥': Hospital,
  '👮': Shield,
  '🚑': Ambulance,
  '⛽': Fuel,
  '🏨': Landmark,
  '🍴': Utensils,
  '🍽️': Utensils,
  '➕': Cross,
  '🏧': Landmark,
  '🗺️': Map,
  '🌐': Map,
  '⏱️': Clock3,
  '🕘': Clock3,
  '🚪': LogOut,
  '🔖': Bookmark,
  '⚠️': TriangleAlert,
  '🚨': Siren,
  '🌊': TriangleAlert,
  '🔥': Siren,
  '🚧': Construction,
  'ℹ️': Info,
  '🌿': Leaf,
  '🔺': TriangleAlert,
  'ᛒ': Radio,
  '＋': Cross,
  '⌕': Search,
};

function LineGlyph({ name, size = 18, color = C.muted }: { name: string; size?: number; color?: string }) {
  const Icon = UI_ICONS[name] ?? Info;
  return <Icon color={color} size={size} strokeWidth={1.8} />;
}

/* ───────────────────────── Types ───────────────────────── */
type User = { id: string; email: string; display_name?: string | null; phone_number?: string | null };
type AuthSession = { access_token: string; token_type: 'bearer'; user: User };
type EmergencyContact = { id: string; name: string; phone: string };
type SavedPlace = { name: string; lat: number; lng: number };
type EmergencyDetails = { name: string; phone: string; blood_group: string; notes: string; share_info: boolean };
type AccountProfile = {
  initialized: boolean;
  display_name: string | null;
  phone_number: string | null;
  vehicle_number: string | null;
  emergency_contacts: EmergencyContact[];
  saved_places: SavedPlace[];
  emergency_details: EmergencyDetails;
  profile_photo_data: string | null;
};
type AccountProfilePatch = Partial<Pick<
  AccountProfile,
  'display_name' | 'phone_number' | 'vehicle_number' | 'emergency_contacts' | 'saved_places' | 'emergency_details'
>>;
type ProfileMigrationCategory = 'profile_photo' | 'emergency_contacts' | 'vehicle_details' | 'saved_places';
type ProfileMigrationResponse = { imported: boolean; profile: AccountProfile };
type ProfileMigrationStatus = { completed_categories: ProfileMigrationCategory[] };
type DeviceProfileMigration = {
  deviceId: string;
  categories: ProfileMigrationCategory[];
  vehicleNumber?: string;
  emergencyContacts?: EmergencyContact[];
  savedPlaces?: SavedPlace[];
  profilePhotoUri?: string;
};
type SavedBlePeer = NearbyBlePeer & { connected: boolean };
type ApiOptions = { method?: string; body?: unknown };
type CommunityReport = {
  id: number;
  created_at: string;
  incident_type: string;
  severity: string;
  lat: number;
  lng: number;
  description: string | null;
  media_url: string | null;
  credibility: number;
  validated: boolean;
  upvotes: number;
  downvotes: number;
  user_id: string | null;
};
type ReportType = 'pothole' | 'traffic_jam' | 'accident' | 'flooded_road';
type TripVehicle = 'bike' | 'car' | 'ev' | 'bus';
type TripPreference = 'best' | 'safest' | 'fuel_saver' | 'less_traffic';
type TripPlace = { name: string; lat: number; lng: number };
type TripStop = { id: number; place: TripPlace | null };
type PendingTripStopUndo = { stop: TripStop; index: number };
type PendingEmergencyContactUndo = { contact: EmergencyContact; index: number };
type TripLeg = { origin_name: string; destination_name: string; distance_m: number; duration_s: number };
type TripRoute = {
  rank: number;
  points: { lat: number; lng: number }[];
  legs: TripLeg[];
  distance_m: number;
  duration_s: number;
  safety_score: number | null;
  fuel_litres: number | null;
  energy_kwh: number | null;
  estimated_cost: number | null;
  explanation: string;
};
type TripPlan = {
  provider: string;
  active_hazards: number;
  vehicle_type: TripVehicle;
  preference: TripPreference;
  traffic_data_available: boolean;
  routes: TripRoute[];
  ranking_note: string;
  estimation_note: string;
};
type SavedRoute = {
  id: number;
  created_at: string;
  user_id: string;
  origin_name: string;
  destination_name: string;
  distance_km: number;
  duration_minutes: number;
  safety_score: number;
  route_type: string;
  provider: string;
  is_saved: boolean;
};

function parseBackendUtcTimestamp(value: string) {
  return new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`);
}

function sanitizeContactName(value: string) {
  return Array.from(value)
    .filter((character) => /[\p{Letter}\p{Mark}\p{Extended_Pictographic}\u200d\ufe0f\s]/u.test(character))
    .join('')
    .replace(/\s{2,}/g, ' ');
}

let nextTripStopId = 0;

const expoHost = Constants.expoConfig?.hostUri?.split(':')[0];
const developmentHost = expoHost && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(expoHost)
  ? expoHost
  : Platform.OS === 'android' ? '10.206.248.33' : 'localhost';
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\s/g, '');
const API_URL = configuredApiUrl || `http://${developmentHost}:8000/api/v1`;
const SAVED_BLE_PEERS_KEY = 'safepath-nearby-bluetooth-peers';
const SAVED_PLACES_KEY = 'safepath-saved-places';
const PROFILE_PHOTO_KEY = 'safepath-profile-photo';
const PROFILE_PHOTO_PENDING_USER_KEY = 'safepath-profile-photo-pending-user';
const VEHICLE_NUMBER_KEY = 'safepath-vehicle-number';
const EMERGENCY_CONTACTS_KEY = 'safepath-emergency-contacts';
const PROFILE_MIGRATION_DEVICE_ID_KEY = 'safepath-profile-migration-device-id';
const AUTH_SESSION_KEY = 'safepath-auth-session';
const AUTO_ACCIDENT_DETECTION_KEY = 'safepath-auto-accident-detection';
const MAX_SAVED_BLE_PEERS = 5;
let apiAccessToken: string | null = null;
let profileMigrationDeviceIdPromise: Promise<string> | null = null;

function getProfileMigrationDeviceId(): Promise<string> {
  if (!profileMigrationDeviceIdPromise) {
    profileMigrationDeviceIdPromise = AsyncStorage.getItem(PROFILE_MIGRATION_DEVICE_ID_KEY)
      .then(async (storedId) => {
        if (storedId) return storedId;
        const newId = `safepath-device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        await AsyncStorage.setItem(PROFILE_MIGRATION_DEVICE_ID_KEY, newId);
        return newId;
      })
      .catch((error: unknown) => {
        profileMigrationDeviceIdPromise = null;
        throw error;
      });
  }

  return profileMigrationDeviceIdPromise;
}

function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object' || !('access_token' in value) || !('user' in value)) return false;
  const session = value as { access_token?: unknown; user?: unknown };
  if (typeof session.access_token !== 'string' || !session.user || typeof session.user !== 'object') return false;
  const user = session.user as { id?: unknown; email?: unknown };
  return typeof user.id === 'string' && typeof user.email === 'string';
}

async function persistAuthSession(session: AuthSession): Promise<void> {
  await AsyncStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  apiAccessToken = session.access_token;
}

function isSavedBlePeer(value: unknown): value is SavedBlePeer {
  if (!value || typeof value !== 'object') return false;
  const peer = value as Record<string, unknown>;
  return typeof peer.id === 'string'
    && typeof peer.name === 'string'
    && Number.isFinite(peer.rssi)
    && typeof peer.connected === 'boolean';
}

async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let response: Response;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(apiAccessToken ? { Authorization: `Bearer ${apiAccessToken}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    const reason = error instanceof Error ? ` ${error.message}` : '';
    const message = error instanceof Error && error.name === 'AbortError'
      ? 'The SafePath API did not respond within 10 seconds.'
      : `Could not reach the SafePath API at ${API_URL}. Start the backend and set EXPO_PUBLIC_API_URL to its address if you are using a physical device.${reason}`;
    throw new Error(
      message,
    );
  } finally {
    clearTimeout(timeoutId);
  }
  if (!response.ok) {
    const body = await response.text();
    let detail = body;
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
        const apiDetail = parsed.detail;
        if (typeof apiDetail === 'string') {
          detail = apiDetail;
        } else if (Array.isArray(apiDetail)) {
          detail = apiDetail
            .map((item) => item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string'
              ? item.msg
              : null)
            .filter((message): message is string => message !== null)
            .join(' ');
        }
      }
    } catch {
      // Keep the response body as-is when the server does not return JSON.
    }
    throw new Error(detail || `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function uploadAccountProfilePhoto(uri: string): Promise<AccountProfile>;
function uploadAccountProfilePhoto(uri: string, migrationDeviceId: string): Promise<ProfileMigrationResponse>;
async function uploadAccountProfilePhoto(
  uri: string,
  migrationDeviceId?: string,
): Promise<AccountProfile | ProfileMigrationResponse> {
  const formData = new FormData();
  formData.append('file', new File(uri));
  if (migrationDeviceId) formData.append('device_id', migrationDeviceId);
  const response = await fetch(
    migrationDeviceId
      ? `${API_URL}/users/profile/migrations/photo`
      : `${API_URL}/users/profile/photo`,
    {
    method: migrationDeviceId ? 'POST' : 'PUT',
    headers: apiAccessToken ? { Authorization: `Bearer ${apiAccessToken}` } : {},
    body: formData,
  });
  if (!response.ok) {
    const body = await response.text();
    let detail = body;
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
        if (typeof parsed.detail === 'string') detail = parsed.detail;
      }
    } catch {
      // Preserve the provider response when it is not JSON.
    }
    throw new Error(detail || `Profile photo upload failed (${response.status}).`);
  }
  return response.json() as Promise<AccountProfile | ProfileMigrationResponse>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timeoutId);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeoutId);
        reject(error);
      },
    );
  });
}

function formatTripDistance(distanceM: number) {
  return distanceM >= 1000 ? `${(distanceM / 1000).toFixed(1)} km` : `${Math.round(distanceM)} m`;
}

function formatTripDuration(durationS: number) {
  const minutes = Math.max(1, Math.round(durationS / 60));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes} min`;
}

const TABS = [
  { key: 'home', label: 'Home', icon: House },
  { key: 'navigate', label: 'Map', icon: Crosshair },
  { key: 'trip', label: 'Trips', icon: ClipboardList },
  { key: 'community', label: 'Alerts', icon: Bell },
  { key: 'profile', label: 'Profile', icon: UserRound },
] satisfies { key: Screen; label: string; icon: React.ComponentType<{ color?: string; size?: number; strokeWidth?: number }> }[];
const TAB_SCREENS: Screen[] = ['home', 'navigate', 'navigate2', 'trip', 'route', 'community', 'profile', 'settings', 'nearby', 'offline', 'comm', 'emergency', 'sos'];
const TITLES: Partial<Record<Screen, string>> = {
  trip: 'Trip Planner', sos: 'Emergency SOS', comm: 'Communication', nearby: 'Nearby Services',
  offline: 'Offline Maps', route: 'Route Details', profile: 'Profile', community: 'Community Reports',
  settings: 'Settings', emergency: 'Emergency User Details',
};

/* ───────────────────────── Small components ───────────────────────── */
function SwipeableTripStop({
  index,
  enabled,
  onMove,
  onDelete,
  restored,
  rowType = 'stop',
  children,
}: {
  index: number;
  enabled: boolean;
  onMove: (from: number, to: number) => void;
  onDelete: (index: number) => void;
  restored: boolean;
  rowType?: 'stop' | 'contact';
  children: React.ReactNode;
}) {
  const translationX = useRef(new Animated.Value(restored ? -48 : 0)).current;
  const translationY = useRef(new Animated.Value(0)).current;
  const touchStartedAt = useRef(0);
  const rowHeight = useRef(100);
  const [dragging, setDragging] = useState(false);
  const [swiping, setSwiping] = useState(false);

  useEffect(() => {
    if (restored) {
      Animated.spring(translationX, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 0 }).start();
    }
  }, [restored, translationX]);

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, gesture) => {
      const horizontalSwipe = gesture.dx < -20 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2;
      const heldReorder = enabled && Date.now() - touchStartedAt.current >= 350 && Math.abs(gesture.dy) > 8;
      return horizontalSwipe || heldReorder;
    },
    onMoveShouldSetPanResponder: (_, gesture) => {
      const horizontalSwipe = gesture.dx < -20 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2;
      const heldReorder = enabled && Date.now() - touchStartedAt.current >= 350 && Math.abs(gesture.dy) > 8;
      return horizontalSwipe || heldReorder;
    },
    onPanResponderGrant: () => setDragging(true),
    onPanResponderMove: (_, gesture) => {
      if (Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2) {
        const swipeX = Math.min(0, gesture.dx);
        translationX.setValue(swipeX);
        setSwiping(swipeX < -12);
      } else if (enabled && Date.now() - touchStartedAt.current >= 350) {
        setSwiping(false);
        translationY.setValue(gesture.dy);
      }
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dx <= -70 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2) {
        Animated.timing(translationX, { toValue: -320, duration: 180, useNativeDriver: true }).start(() => onDelete(index));
        return;
      }
      setSwiping(false);
      if (enabled && Date.now() - touchStartedAt.current >= 350 && Math.abs(gesture.dy) > 8) {
        const offset = Math.round(gesture.dy / Math.max(rowHeight.current, 80));
        if (offset !== 0) onMove(index, index + offset);
      }
      setDragging(false);
      Animated.parallel([
        Animated.spring(translationX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }),
        Animated.spring(translationY, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }),
      ]).start();
    },
    onPanResponderTerminate: () => {
      setDragging(false);
      setSwiping(false);
      Animated.parallel([
        Animated.spring(translationX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }),
        Animated.spring(translationY, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }),
      ]).start();
    },
    onPanResponderTerminationRequest: () => false,
  }), [enabled, index, onDelete, onMove, translationX, translationY]);

  return (
    <View style={s.tripSwipeWrap}>
      <View pointerEvents="none" style={[
        s.tripSwipeDeleteUnderlay,
        rowType === 'contact' && s.contactSwipeDeleteUnderlay,
        !swiping && s.tripSwipeDeleteHidden,
      ]}>
        <Trash2 color={C.white} size={19} />
        <Text style={s.tripSwipeDeleteText}>Delete</Text>
      </View>
      <Animated.View
        {...responder.panHandlers}
        onTouchStart={() => { touchStartedAt.current = Date.now(); }}
        onLayout={(event) => { rowHeight.current = event.nativeEvent.layout.height; }}
        style={[
          rowType === 'contact' ? s.contactCard : s.tripStop,
          dragging && s.tripStopDragging,
          { transform: [{ translateX: translationX }, { translateY: translationY }] },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

function TripStopUndoStrip({ message, onUndo }: { message: string; onUndo: () => void }) {
  return (
    <View style={s.tripUndoStrip}>
      <Text style={s.tripUndoText}>{message}</Text>
      <Pressable onPress={onUndo} accessibilityRole="button" accessibilityLabel={`Undo ${message.toLowerCase()}`} hitSlop={8}>
        <Text style={s.tripUndoAction}>Undo</Text>
      </Pressable>
    </View>
  );
}

function NavigationBottomSheet({
  durationText,
  distanceText,
  arrivalText,
  vehicleLabel,
  onHome,
  onExit,
  onRouteInfo,
  onVehicle,
  onShare,
  onSavePlace,
}: {
  durationText: string;
  distanceText: string;
  arrivalText: string;
  vehicleLabel: string;
  onHome: () => void;
  onExit: () => void;
  onRouteInfo: () => void;
  onVehicle: () => void;
  onShare: () => void;
  onSavePlace: () => void;
}) {
  const [viewportHeight, setViewportHeight] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const translateY = useRef(new Animated.Value(0)).current;
  const dragStart = useRef(0);
  const currentY = useRef(0);
  const sheetHeight = viewportHeight > 0
    ? Math.min(190, Math.max(180, viewportHeight * 0.23))
    : 184;
  const peekHeight = Math.min(86, sheetHeight);
  const collapsedOffset = sheetHeight - peekHeight;

  const animateTo = useCallback((shouldExpand: boolean) => {
    const target = shouldExpand ? 0 : collapsedOffset;
    currentY.current = target;
    setExpanded(shouldExpand);
    Animated.spring(translateY, {
      toValue: target,
      useNativeDriver: true,
      speed: 20,
      bounciness: 0,
    }).start();
  }, [collapsedOffset, translateY]);

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
    onPanResponderGrant: () => {
      dragStart.current = currentY.current;
    },
    onPanResponderMove: (_, gesture) => {
      const nextY = Math.max(0, Math.min(collapsedOffset, dragStart.current + gesture.dy));
      currentY.current = nextY;
      translateY.setValue(nextY);
    },
    onPanResponderRelease: (_, gesture) => {
      const shouldExpand = gesture.vy < -0.35 || currentY.current < collapsedOffset / 2;
      animateTo(shouldExpand);
    },
    onPanResponderTerminate: () => animateTo(currentY.current < collapsedOffset / 2),
  }), [animateTo, collapsedOffset, translateY]);

  useEffect(() => {
    const target = expanded ? 0 : collapsedOffset;
    currentY.current = target;
    translateY.setValue(target);
  }, [collapsedOffset, expanded, translateY]);

  const actions = [
    { Icon: Navigation, label: 'Route Info', onPress: onRouteInfo },
    { Icon: Car, label: 'Vehicle', onPress: onVehicle },
    { Icon: Share2, label: 'Share', onPress: onShare },
    { Icon: Bookmark, label: 'Save Place', onPress: onSavePlace },
  ];

  return (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
    >
      <Animated.View
        style={[
          s.navigationSheet,
          { height: sheetHeight, transform: [{ translateY }] },
        ]}
      >
        <View {...responder.panHandlers} style={[s.navigationSheetDragArea, !expanded && s.navigationSheetPeekDragArea]}>
          <View style={s.navigationSheetGrabber} />
        </View>
        <View {...responder.panHandlers} style={s.navigationPeekContent}>
          <View style={s.navigationPeekInfoRow}>
            <Pressable
              onPress={onHome}
              style={s.navigationPeekHome}
              accessibilityRole="button"
              accessibilityLabel="Go to Home"
            >
              <House color={C.white} size={28} strokeWidth={2} />
            </Pressable>
            <View style={s.navigationPeekDivider} />
            <View style={s.navigationPeekSummary}>
              <Text style={s.navigationPeekDuration} numberOfLines={1}>{durationText}</Text>
              <Text style={s.navigationPeekSubtitle} numberOfLines={1}>{distanceText}</Text>
            </View>
            <View style={s.navigationPeekDivider} />
            <View style={s.navigationPeekSummary}>
              <View style={s.navigationPeekArrivalRow}>
                <Flag color={C.white} size={21} strokeWidth={2} />
                <Text style={s.navigationPeekArrival} numberOfLines={1}>{arrivalText}</Text>
              </View>
              <Text style={s.navigationPeekSubtitle}>Arrival</Text>
            </View>
            <Pressable
              onPress={onExit}
              style={s.navigationPeekExit}
              accessibilityRole="button"
              accessibilityLabel="Exit navigation"
            >
              <View style={s.navigationPeekExitContent}>
                <X color={C.bg} size={18} strokeWidth={1.8} />
                <Text style={s.navigationPeekExitText}>Exit</Text>
              </View>
            </Pressable>
          </View>
          {expanded ? (
            <View style={s.navigationPeekActions}>
              {actions.map((action) => (
                <Pressable
                  key={action.label}
                  onPress={action.onPress}
                  style={s.navigationPeekAction}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                >
                  {action.label === 'Vehicle'
                    ? <Text style={s.navigationPeekVehicleIcon}>{vehicleLabel}</Text>
                    : <action.Icon color={C.blue} size={22} strokeWidth={2} />}
                  <Text style={s.navigationPeekActionLabel} numberOfLines={1}>{action.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

function SlideToConfirm({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => Promise<void> }) {
  const thumbSize = 56;
  const trackBorderWidth = 1;
  const translateX = useRef(new Animated.Value(0)).current;
  const trackWidth = useRef(0);
  const dragStart = useRef(0);
  const position = useRef(0);
  const confirmedRef = useRef(false);
  const onConfirmRef = useRef(onConfirm);
  const disabledRef = useRef(disabled);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  onConfirmRef.current = onConfirm;
  disabledRef.current = disabled;

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => (
      !disabledRef.current
      && !confirmedRef.current
      && gesture.dx > 2
      && Math.abs(gesture.dx) > Math.abs(gesture.dy)
    ),
    onPanResponderGrant: () => {
      dragStart.current = position.current;
    },
    onPanResponderMove: (_, gesture) => {
      const maxPosition = Math.max(0, trackWidth.current - trackBorderWidth * 2 - thumbSize);
      position.current = Math.max(0, Math.min(maxPosition, dragStart.current + gesture.dx));
      translateX.setValue(position.current);
    },
    onPanResponderRelease: () => {
      const maxPosition = Math.max(0, trackWidth.current - trackBorderWidth * 2 - thumbSize);
      if (maxPosition > 0 && position.current >= maxPosition * 0.9) {
        position.current = maxPosition;
        translateX.setValue(maxPosition);
        confirmedRef.current = true;
        setConfirmed(true);
        void onConfirmRef.current().finally(() => {
          confirmedRef.current = false;
          setConfirmed(false);
          position.current = 0;
          Animated.spring(translateX, { toValue: 0, useNativeDriver: false, speed: 22, bounciness: 0 }).start();
        });
        return;
      }
      position.current = 0;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: false, speed: 22, bounciness: 0 }).start();
    },
    onPanResponderTerminate: () => {
      position.current = 0;
      Animated.spring(translateX, { toValue: 0, useNativeDriver: false, speed: 22, bounciness: 0 }).start();
    },
  }), [thumbSize, trackBorderWidth, translateX]);

  const maxPosition = Math.max(1, layoutWidth - trackBorderWidth * 2 - thumbSize);
  const fillWidth = translateX.interpolate({
    inputRange: [0, maxPosition],
    outputRange: [thumbSize, Math.max(layoutWidth - trackBorderWidth * 2, thumbSize)],
    extrapolate: 'clamp',
  });

  return (
    <View style={s.sosSlideSection}>
      <View
        style={[s.sosSlideTrack, disabled && { opacity: 0.55 }]}
        onLayout={(event) => {
          trackWidth.current = event.nativeEvent.layout.width;
          setLayoutWidth(event.nativeEvent.layout.width);
        }}
      >
        <Animated.View style={[s.sosSlideFill, { width: fillWidth }]} />
        <Text pointerEvents="none" style={s.sosSlideLabel}>
          {disabled ? 'Sending…' : confirmed ? 'Confirmed' : 'Activate Emergency SOS'}
        </Text>
        <Animated.View
          {...responder.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Slide to confirm emergency SOS"
          accessibilityHint="Drag the knob to the end to send an emergency SOS"
          accessibilityState={{ disabled, checked: confirmed }}
          style={[
            s.sosSlideThumb,
            confirmed && s.sosSlideThumbConfirmed,
            { transform: [{ translateX }] },
          ]}
        >
          {confirmed
            ? <Check color={C.bg} size={28} strokeWidth={2} />
            : <ArrowRight color={C.white} size={28} strokeWidth={1.8} />}
        </Animated.View>
      </View>
    </View>
  );
}

function Btn({ title, onPress, outline, danger, pill, disabled, small, icon }: {
  title: string; onPress: () => void; outline?: boolean; danger?: boolean; pill?: boolean; disabled?: boolean; small?: boolean; icon?: string;
}) {
  const foregroundColor = danger || !outline ? C.bg : C.white;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        s.btn,
        small && { minHeight: 44 },
        outline && s.btnOutline,
        danger && { backgroundColor: C.red },
        pill && { borderRadius: RADIUS.sm },
        disabled && { opacity: 0.5 },
        pressed && { opacity: 0.92 },
      ]}
    >
      <View style={s.btnContent}>
        {icon ? <LineGlyph name={icon} color={foregroundColor} size={18} /> : null}
        <Text style={[s.btnText, { color: foregroundColor }]}>{title}</Text>
      </View>
    </Pressable>
  );
}

function Field({ label, value, onChangeText, placeholder, secure, keyboardType, icon, maxLength }: {
  label?: string; value: string; onChangeText?: (v: string) => void; placeholder?: string;
  secure?: boolean; keyboardType?: 'default' | 'email-address' | 'phone-pad'; icon?: string; maxLength?: number;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  return (
    <View style={{ marginTop: 12 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.inputWrap}>
        {icon ? <LineGlyph name={icon} size={18} /> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          accessibilityLabel={label ?? placeholder ?? 'Input'}
          placeholder={placeholder ?? label}
          placeholderTextColor={C.muted}
          secureTextEntry={secure && !passwordVisible}
          keyboardType={keyboardType}
          maxLength={maxLength}
          autoCapitalize="none"
          style={[s.input, secure && { paddingRight: SPACE.sm }]}
        />
        {secure ? (
          <Pressable
            onPress={() => setPasswordVisible((visible) => !visible)}
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
            hitSlop={8}
            style={{ padding: SPACE.xs }}
          >
            {passwordVisible
              ? <EyeOff color={C.muted} size={19} strokeWidth={1.8} />
              : <Eye color={C.muted} size={19} strokeWidth={1.8} />}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const COUNTRY_CODES = [
  { country: 'India', code: '+91' },
  { country: 'United States', code: '+1' },
  { country: 'United Kingdom', code: '+44' },
  { country: 'United Arab Emirates', code: '+971' },
  { country: 'Australia', code: '+61' },
  { country: 'Canada', code: '+1' },
] as const;

function CountryPhoneField({ label, countryCode, onCountryCodeChange, value, onChangeText }: {
  label: string;
  countryCode: string;
  onCountryCodeChange: (code: string) => void;
  value: string;
  onChangeText: (value: string) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <View style={{ marginTop: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable style={[s.inputWrap, { width: 110, justifyContent: 'center' }]} onPress={() => setPickerOpen(true)}>
        <View style={s.countryCodeValue}>
          <Text style={s.input}>{countryCode}</Text>
          <ChevronDown color={C.muted} size={16} strokeWidth={1.8} />
        </View>
        </Pressable>
        <View style={[s.inputWrap, { flex: 1 }]}>
          <TextInput
            value={value}
            onChangeText={(input) => onChangeText(input.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit number"
            placeholderTextColor={C.muted}
            keyboardType="phone-pad"
            maxLength={10}
            style={s.input}
          />
        </View>
      </View>
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={s.modalBackdrop} onPress={() => setPickerOpen(false)}>
          <View style={s.modalCard}>
            <Text style={s.h2}>Select country code</Text>
            {COUNTRY_CODES.map((option) => (
              <Pressable
                key={`${option.country}-${option.code}`}
                style={s.row}
                onPress={() => {
                  onCountryCodeChange(option.code);
                  setPickerOpen(false);
                }}
              >
                <Text style={s.rowTitle}>{option.country}</Text>
                <Text style={s.rowValue}>{option.code}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function Row({ icon, title, value, onPress, valueColor, last }: {
  icon?: string; title: string; value?: string; onPress?: () => void; valueColor?: string; last?: boolean;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[title, value].filter(Boolean).join(', ')}
      accessibilityState={{ disabled: !onPress }}
      style={[s.row, last && { borderBottomWidth: 0 }]}
    >
      {icon ? <View style={s.rowIconWrap}><LineGlyph name={icon} size={18} /></View> : null}
      <Text style={s.rowTitle}>{title}</Text>
      {value ? <Text style={[s.rowValue, valueColor ? { color: valueColor } : null]}>{value}</Text> : null}
      {onPress ? <ChevronRight color={C.muted} size={18} strokeWidth={1.8} /> : null}
    </Pressable>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return <View style={s.group}>{children}</View>;
}

function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: string }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <View style={s.chipContent}>
        {icon ? <LineGlyph name={icon} size={16} color={active ? C.bg : C.muted} /> : null}
        <Text style={[s.white12, active && { color: C.bg }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return <Text style={s.section}>{children}</Text>;
}

function TripPlaceField({ label, value, onChange, accessory }: {
  label: string;
  value: TripPlace | null;
  onChange: (place: TripPlace | null) => void;
  accessory?: React.ReactNode;
}) {
  const [query, setQuery] = useState(value?.name ?? '');
  const [suggestions, setSuggestions] = useState<TripPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function searchPlaces() {
    if (query.trim().length < 2) {
      setError('Enter at least 2 characters to search.');
      return;
    }
    setLoading(true);
    setError('');
    setSuggestions([]);
    try {
      const results = await api<TripPlace[]>(`/routes/places/search?q=${encodeURIComponent(query.trim())}`);
      setSuggestions(results);
      if (results.length === 0) setError('No matching places found.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Place search failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={{ marginTop: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={accessory ? s.tripPlaceFieldRow : undefined}>
        <View style={accessory ? s.tripPlaceFieldMain : undefined}>
          <View style={s.inputWrap}>
            <TextInput
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                setSuggestions([]);
                setError('');
                onChange(null);
              }}
              placeholder="Search a place"
              placeholderTextColor={C.muted}
              style={s.input}
              returnKeyType="search"
              onSubmitEditing={searchPlaces}
            />
            <Pressable onPress={searchPlaces} disabled={loading} accessibilityRole="button">
              {loading ? <ActivityIndicator color={C.blueLight} /> : <Text style={{ color: C.blueLight, fontWeight: '700' }}>Search</Text>}
            </Pressable>
          </View>
        </View>
        {accessory}
      </View>
      {value ? <Text style={s.mini}>Selected: {value.name}</Text> : null}
      {suggestions.map((place, index) => (
        <Pressable
          key={`${place.lat},${place.lng},${index}`}
          style={s.placeSuggestion}
          onPress={() => {
            setQuery(place.name);
            setSuggestions([]);
            setError('');
            onChange(place);
          }}
        >
          <Text style={s.white12}>{place.name}</Text>
        </Pressable>
      ))}
      {error ? <Text style={{ color: C.orange, fontSize: 12, marginTop: 6 }}>{error}</Text> : null}
    </View>
  );
}

/* ───────────────────────── Stylised map ───────────────────────── */
type Pt = [number, number]; // fractions of map width/height (0..1)

function MapMockOld({ variant = 1, hazards = false }: { variant?: 1 | 2; hazards?: boolean }) {
  const [size, setSize] = useState({ w: 0, h: 0 });

  // draws a straight segment between two fractional points
  const seg = (a: Pt, b: Pt, thick: number, color: string, key: string, glow = false) => {
    const x1 = a[0] * size.w, y1 = a[1] * size.h, x2 = b[0] * size.w, y2 = b[1] * size.h;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    return (
      <View
        key={key}
        style={{
          position: 'absolute',
          width: len,
          height: thick,
          left: (x1 + x2) / 2 - len / 2,
          top: (y1 + y2) / 2 - thick / 2,
          backgroundColor: color,
          borderRadius: thick / 2,
          transform: [{ rotate: `${ang}deg` }],
          ...(glow ? { opacity: 0.95 } : null),
        }}
      />
    );
  };

  const roads: [Pt, Pt, number][] = [
    [[0, 0.1], [1, 0.55], 10],
    [[0, 0.85], [1, 0.25], 8],
    [[0.3, 0], [0.45, 1], 6],
    [[0.7, 0], [0.6, 1], 6],
    [[0, 0.5], [1, 0.62], 5],
    [[0, 0.3], [1, 0.12], 5],
  ];
  const route: Pt[] =
    variant === 1
      ? [[0.5, 0.82], [0.52, 0.6], [0.4, 0.45], [0.46, 0.28], [0.36, 0.12]]
      : [[0.5, 0.82], [0.6, 0.62], [0.72, 0.42], [0.82, 0.2]];

  const pins: Pt[] = [[0.22, 0.1], [0.72, 0.06], [0.88, 0.5], [0.12, 0.45]];

  return (
    <View style={s.map} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size.w > 0 ? (
        <>
          {roads.map(([a, b, t], i) => seg(a, b, t, C.panel2, `r${i}`))}
          {route.slice(0, -1).map((p, i) => seg(p, route[i + 1], 6, C.blue, `rt${i}`))}
          {pins.map((p, i) => (
            <View key={`p${i}`} style={[s.pin, { left: p[0] * size.w - 10, top: p[1] * size.h - 20 }]}>
              <MapPin color={C.blue} size={20} strokeWidth={1.8} />
            </View>
          ))}
          {hazards ? (
            <View style={[s.pin, { left: 0.55 * size.w - 10, top: 0.5 * size.h - 12 }]}>
              <TriangleAlert color={C.orange} size={20} strokeWidth={1.8} />
            </View>
          ) : null}
          <View style={[s.userDot, { left: 0.5 * size.w - 23, top: 0.82 * size.h - 23, bottom: undefined }]}>
            <Navigation color={C.white} size={18} strokeWidth={1.8} />
          </View>
        </>
      ) : null}
    </View>
  );
}

/* ───────────────────────── App ───────────────────────── */
export default function App() {
  const systemColorScheme = useColorScheme();
  const [stack, setStack] = useState<Screen[]>(['splash']);
  const screen = stack[stack.length - 1];
  const navAnimations = useRef(TABS.map((_, index) => new Animated.Value(index === 0 ? 1 : 0))).current;
  const [sosPositionReady, setSosPositionReady] = useState(false);
  const sosPositionRef = useRef<{ x: number; y: number } | null>(null);
  const sosAnimatedPosition = useRef(new Animated.ValueXY()).current;
  const sosBoundsRef = useRef({ width: 430, height: 800 });
  const sosDragStart = useRef({ x: 0, y: 0 });
  const sosDragTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sosDragging = useRef(false);
  const sosHoldActive = useRef(false);
  const sosResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      sosHoldActive.current = false;
      sosDragging.current = false;
      sosDragTimer.current = setTimeout(() => {
        sosHoldActive.current = true;
      }, 180);
    },
    onPanResponderMove: (_, gesture) => {
      if (!sosHoldActive.current) return;
      if (!sosDragging.current) {
        sosDragging.current = true;
        sosDragStart.current = sosPositionRef.current ?? { x: 0, y: 0 };
      }
      const bounds = sosBoundsRef.current;
      const position = {
        x: Math.max(0, Math.min(bounds.width - 58, sosDragStart.current.x + gesture.dx)),
        y: Math.max(0, Math.min(bounds.height - 58, sosDragStart.current.y + gesture.dy)),
      };
      sosPositionRef.current = position;
      sosAnimatedPosition.setValue(position);
    },
    onPanResponderRelease: () => {
      if (sosDragTimer.current) clearTimeout(sosDragTimer.current);
      if (!sosDragging.current && !sosHoldActive.current) {
        setStack((current) => [...current, 'sos']);
      }
      sosHoldActive.current = false;
      sosDragging.current = false;
    },
    onPanResponderTerminate: () => {
      if (sosDragTimer.current) clearTimeout(sosDragTimer.current);
      sosHoldActive.current = false;
      sosDragging.current = false;
    },
  }), [sosAnimatedPosition]);

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleNumberDraft, setVehicleNumberDraft] = useState('');
  const [vehicleNumberLoading, setVehicleNumberLoading] = useState(true);
  const [vehicleEditorOpen, setVehicleEditorOpen] = useState(false);
  const [deviceProfileMigration, setDeviceProfileMigration] = useState<DeviceProfileMigration | null>(null);
  const [migrationSelection, setMigrationSelection] = useState<ProfileMigrationCategory[]>([]);
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const migrationPromptedUsers = useRef(new Set<string>());
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [savedPlacesLoading, setSavedPlacesLoading] = useState(true);
  const [savedPlacesPickerOpen, setSavedPlacesPickerOpen] = useState(false);
  const [profilePhotoUri, setProfilePhotoUri] = useState<string | null>(null);
  const [profilePhotoPreviewOpen, setProfilePhotoPreviewOpen] = useState(false);
  const [profilePhotoActionsOpen, setProfilePhotoActionsOpen] = useState(false);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [savedRoutesLoading, setSavedRoutesLoading] = useState(false);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [batteryLoading, setBatteryLoading] = useState(true);
  const [emergencyContacts, setEmergencyContacts] = useState<EmergencyContact[]>([]);
  const [contactNameDraft, setContactNameDraft] = useState('');
  const [contactPhoneDraft, setContactPhoneDraft] = useState('');
  const [contactEditorOpen, setContactEditorOpen] = useState(false);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [savedBlePeers, setSavedBlePeers] = useState<SavedBlePeer[]>([]);
  const savedBlePeersRef = useRef<SavedBlePeer[]>([]);
  const [savedBlePeersLoaded, setSavedBlePeersLoaded] = useState(false);
  const nearbyBlePeersRef = useRef<NearbyBlePeer[]>([]);
  const pendingBlePeerIdsRef = useRef<Set<string>>(new Set());
  const [nearbyBlePeers, setNearbyBlePeers] = useState<NearbyBlePeer[]>([]);
  const [bleStatus, setBleStatus] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [bleError, setBleError] = useState('');
  const [peerPickerOpen, setPeerPickerOpen] = useState(false);
  const [bleScanning, setBleScanning] = useState(false);
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false);
  const [broadcastDraft, setBroadcastDraft] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);

  // form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetPasswordConfirmation, setResetPasswordConfirmation] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [signUpMode, setSignUpMode] = useState(false);
  const [search, setSearch] = useState('');

  // trip state
  const [tripOrigin, setTripOrigin] = useState<TripPlace | null>(null);
  const [tripDestination, setTripDestination] = useState<TripPlace | null>(null);
  const [tripStops, setTripStops] = useState<TripStop[]>([]);
  const [pendingTripStopUndo, setPendingTripStopUndo] = useState<PendingTripStopUndo | null>(null);
  const [restoredTripStopId, setRestoredTripStopId] = useState<number | null>(null);
  const pendingTripStopUndoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingEmergencyContactUndo, setPendingEmergencyContactUndo] = useState<PendingEmergencyContactUndo | null>(null);
  const [restoredEmergencyContactId, setRestoredEmergencyContactId] = useState<string | null>(null);
  const pendingEmergencyContactUndoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [vehicle, setVehicle] = useState<TripVehicle | null>(null);
  const [navigationVehicle, setNavigationVehicle] = useState<TripVehicle>('car');
  const [navigationVehiclePickerOpen, setNavigationVehiclePickerOpen] = useState(false);
  const [routePref, setRoutePref] = useState<TripPreference>('best');
  const [tripPlan, setTripPlan] = useState<TripPlan | null>(null);
  const [tripRouteIndex, setTripRouteIndex] = useState(0);
  const [tripLoading, setTripLoading] = useState(false);
  const [tripError, setTripError] = useState('');

  // misc ui state
  const [routeTab, setRouteTab] = useState('Overview');
  const [reportFilter, setReportFilter] = useState('All');
  const [communityReports, setCommunityReports] = useState<CommunityReport[]>([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState('');
  const [selectedReportDetails, setSelectedReportDetails] = useState<CommunityReport | null>(null);
  const [reportSelectionMode, setReportSelectionMode] = useState(false);
  const [selectedReportIds, setSelectedReportIds] = useState<number[]>([]);
  const [reportFormOpen, setReportFormOpen] = useState(false);
  const [reportType, setReportType] = useState<ReportType>('pothole');
  const [reportDescription, setReportDescription] = useState('');
  const [reportPhotoUri, setReportPhotoUri] = useState<string | null>(null);
  const [reportLocation, setReportLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [foodFilter, setFoodFilter] = useState<'Veg' | 'Non-Veg'>('Veg');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [darkMode, setDarkMode] = useState<ThemeMode>('System');
  const [, setThemeRevision] = useState(0);
  const [autoAccidentDetectionEnabled, setAutoAccidentDetectionEnabled] = useState(true);
  const [autoAccidentDetectionPreferenceLoaded, setAutoAccidentDetectionPreferenceLoaded] = useState(false);
  const [autoAccidentDetectionSaving, setAutoAccidentDetectionSaving] = useState(false);
  const [disableAccidentDetectionWarningOpen, setDisableAccidentDetectionWarningOpen] = useState(false);
  const [disableAccidentDetectionSeconds, setDisableAccidentDetectionSeconds] = useState(5);
  const [shareInfo, setShareInfo] = useState(true);
  const [bloodGroup, setBloodGroup] = useState('');
  const [notes, setNotes] = useState('');
  const [countdown, setCountdown] = useState(10);
  const [dl, setDl] = useState(45);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [sharedLocation, setSharedLocation] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [sharedRouteOrigin, setSharedRouteOrigin] = useState<TripPlace | null>(null);
  const [sharedRouteMode, setSharedRouteMode] = useState<'drive' | 'preview' | null>(null);
  const [savedRouteOpeningId, setSavedRouteOpeningId] = useState<number | null>(null);
  const [savedRouteDeletingId, setSavedRouteDeletingId] = useState<number | null>(null);
  const [navigationMapSession, setNavigationMapSession] = useState(0);
  const [sosLocation, setSosLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyCategory, setNearbyCategory] = useState('');
  const [nearbyError, setNearbyError] = useState('');
  const isDarkMode = darkMode === 'On' || (darkMode === 'System' && systemColorScheme === 'dark');

  useEffect(() => {
    AsyncStorage.getItem('safepath-dark-mode')
      .then((savedMode) => {
        if (savedMode === 'Off' || savedMode === 'On' || savedMode === 'System') setDarkMode(savedMode);
      })
      .catch((error) => {
        Alert.alert('Appearance setting unavailable', error instanceof Error ? error.message : 'Could not load the saved appearance setting.');
      });
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(AUTO_ACCIDENT_DETECTION_KEY)
      .then((savedSetting) => {
        if (!active) return;
        if (savedSetting === 'true' || savedSetting === 'false') {
          setAutoAccidentDetectionEnabled(savedSetting === 'true');
        }
        setAutoAccidentDetectionPreferenceLoaded(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAutoAccidentDetectionEnabled(false);
        setAutoAccidentDetectionPreferenceLoaded(true);
        Alert.alert(
          'Accident detection setting unavailable',
          error instanceof Error ? error.message : 'Could not load the saved setting. Automatic detection is off.',
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    applyColorScheme(darkMode, systemColorScheme === 'dark');
    s = createStyles();
    refreshLiveMapStyles();
    setThemeRevision((revision) => revision + 1);
  }, [darkMode, systemColorScheme]);

  const selectDarkMode = useCallback((mode: ThemeMode) => {
    setDarkMode(mode);
    AsyncStorage.setItem('safepath-dark-mode', mode).catch((error) => {
      Alert.alert('Appearance setting could not be saved', error instanceof Error ? error.message : 'Please try again.');
    });
  }, []);

  const saveAutoAccidentDetectionSetting = useCallback(async (enabled: boolean) => {
    setAutoAccidentDetectionSaving(true);
    try {
      await AsyncStorage.setItem(AUTO_ACCIDENT_DETECTION_KEY, String(enabled));
      setAutoAccidentDetectionEnabled(enabled);
    } catch (error) {
      Alert.alert(
        'Accident detection setting could not be saved',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setAutoAccidentDetectionSaving(false);
    }
  }, []);

  useEffect(() => {
    if (!disableAccidentDetectionWarningOpen) return;

    setDisableAccidentDetectionSeconds(5);
    const countdownTimer = setInterval(() => {
      setDisableAccidentDetectionSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    const turnOffTimer = setTimeout(() => {
      setDisableAccidentDetectionWarningOpen(false);
      void saveAutoAccidentDetectionSetting(false);
    }, 5000);

    return () => {
      clearInterval(countdownTimer);
      clearTimeout(turnOffTimer);
    };
  }, [disableAccidentDetectionWarningOpen, saveAutoAccidentDetectionSetting]);

  function requestAutoAccidentDetectionChange(enabled: boolean) {
    if (!enabled) {
      setDisableAccidentDetectionWarningOpen(true);
      return;
    }
    void saveAutoAccidentDetectionSetting(true);
  }

  function confirmDisableAutoAccidentDetection() {
    setDisableAccidentDetectionWarningOpen(false);
    void saveAutoAccidentDetectionSetting(false);
  }

  function applyAccountProfile(profile: AccountProfile, accountUserId: string) {
    setUser((current) => current?.id === accountUserId
      ? { ...current, display_name: profile.display_name, phone_number: profile.phone_number }
      : current);
    setVehicleNumber(profile.vehicle_number ?? '');
    setEmergencyContacts(profile.emergency_contacts);
    setSavedPlaces(profile.saved_places);
    setProfilePhotoUri(profile.profile_photo_data);
    setBloodGroup(profile.emergency_details.blood_group);
    setNotes(profile.emergency_details.notes);
    setShareInfo(profile.emergency_details.share_info);
    setName(profile.emergency_details.name || profile.display_name || '');
    const phoneDigits = (profile.emergency_details.phone || profile.phone_number || '').replace(/\D/g, '');
    setPhone(phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits);
    setCountryCode('+91');
    setVehicleNumberLoading(false);
    setContactsLoading(false);
    setSavedPlacesLoading(false);
  }

  function updateAccountProfile(patch: AccountProfilePatch) {
    return api<AccountProfile>('/users/profile', { method: 'PATCH', body: patch });
  }

  useEffect(() => {
    if (user) return;
    let active = true;
    void AsyncStorage.multiGet([
      VEHICLE_NUMBER_KEY,
      EMERGENCY_CONTACTS_KEY,
      SAVED_PLACES_KEY,
      PROFILE_PHOTO_KEY,
    ]).then((entries) => {
      if (!active) return;
      const values = Object.fromEntries(entries);
      const savedNumber = values[VEHICLE_NUMBER_KEY];
      if (savedNumber) setVehicleNumber(savedNumber);
      const contactsJson = values[EMERGENCY_CONTACTS_KEY];
      if (contactsJson) {
        const parsed: unknown = JSON.parse(contactsJson);
        if (!Array.isArray(parsed) || !parsed.every((item) =>
          item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.phone === 'string'
        )) throw new Error('Saved emergency contacts have an invalid format.');
        setEmergencyContacts(parsed as EmergencyContact[]);
      }
      const placesJson = values[SAVED_PLACES_KEY];
      if (placesJson) {
        const parsed: unknown = JSON.parse(placesJson);
        if (!Array.isArray(parsed) || !parsed.every(isSavedPlace)) throw new Error('Saved places have an invalid format.');
        setSavedPlaces(parsed);
      }
      setProfilePhotoUri(values[PROFILE_PHOTO_KEY] ?? null);
    }).catch((error: unknown) => {
      if (active) Alert.alert('Saved profile data unavailable', error instanceof Error ? error.message : 'Could not load saved profile data.');
    }).finally(() => {
      if (!active) return;
      setVehicleNumberLoading(false);
      setContactsLoading(false);
      setSavedPlacesLoading(false);
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setDeviceProfileMigration(null);
      setMigrationSelection([]);
      setMigrationModalOpen(false);
      return;
    }
    let active = true;
    setVehicleNumberLoading(true);
    setContactsLoading(true);
    setSavedPlacesLoading(true);
    setVehicleNumber('');
    setEmergencyContacts([]);
    setSavedPlaces([]);
    setProfilePhotoUri(null);
    setBloodGroup('');
    setNotes('');
    setShareInfo(true);
    setName(user.display_name ?? '');
    setPhone('');
    void (async () => {
      try {
        const profile = await api<AccountProfile>('/users/profile');
        if (!active) return;
        applyAccountProfile(profile, user.id);

        const deviceId = await getProfileMigrationDeviceId();
        const completed = await api<ProfileMigrationStatus>(
          `/users/profile/migrations?device_id=${encodeURIComponent(deviceId)}`
        );
        const entries = await AsyncStorage.multiGet([
          VEHICLE_NUMBER_KEY,
          EMERGENCY_CONTACTS_KEY,
          SAVED_PLACES_KEY,
          PROFILE_PHOTO_KEY,
        ]);
        if (!active) return;
        const values = Object.fromEntries(entries);
        const migrated = new Set(completed.completed_categories);
        const migration: DeviceProfileMigration = { deviceId, categories: [] };
        const savedNumber = values[VEHICLE_NUMBER_KEY]?.trim();
        if (savedNumber && !migrated.has('vehicle_details')) {
          migration.vehicleNumber = savedNumber;
          migration.categories.push('vehicle_details');
        }

        const contactsJson = values[EMERGENCY_CONTACTS_KEY];
        if (contactsJson) {
          const parsed: unknown = JSON.parse(contactsJson);
          if (!Array.isArray(parsed) || !parsed.every((item) =>
            item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.phone === 'string'
          )) throw new Error('Saved emergency contacts have an invalid format.');
          if (parsed.length > 0 && !migrated.has('emergency_contacts')) {
            migration.emergencyContacts = parsed as EmergencyContact[];
            migration.categories.push('emergency_contacts');
          }
        }

        const placesJson = values[SAVED_PLACES_KEY];
        if (placesJson) {
          const parsed: unknown = JSON.parse(placesJson);
          if (!Array.isArray(parsed) || !parsed.every(isSavedPlace)) throw new Error('Saved places have an invalid format.');
          if (parsed.length > 0 && !migrated.has('saved_places')) {
            migration.savedPlaces = parsed;
            migration.categories.push('saved_places');
          }
        }

        const legacyPhoto = values[PROFILE_PHOTO_KEY];
        if (legacyPhoto && !migrated.has('profile_photo')) {
          migration.profilePhotoUri = legacyPhoto;
          migration.categories.push('profile_photo');
        }

        setDeviceProfileMigration(migration.categories.length > 0 ? migration : null);
        setMigrationSelection([]);
        if (migration.categories.length > 0 && !migrationPromptedUsers.current.has(user.id)) {
          migrationPromptedUsers.current.add(user.id);
          setMigrationModalOpen(true);
        }
      } catch (error: unknown) {
        if (active) Alert.alert('Account profile unavailable', error instanceof Error ? error.message : 'Could not sync your account profile.');
      } finally {
        if (!active) return;
        setVehicleNumberLoading(false);
        setContactsLoading(false);
        setSavedPlacesLoading(false);
      }
    })();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setSavedRoutes([]);
      setSavedRoutesLoading(false);
      return;
    }

    setSavedRoutesLoading(true);
    api<SavedRoute[]>(`/routes?user_id=${encodeURIComponent(user.id)}`)
      .then(setSavedRoutes)
      .catch((error) => {
        Alert.alert('Route history unavailable', error instanceof Error ? error.message : 'Could not load route history.');
        setSavedRoutes([]);
      })
      .finally(() => setSavedRoutesLoading(false));
  }, [user]);

  useEffect(() => {
    AsyncStorage.getItem(SAVED_BLE_PEERS_KEY)
      .then((savedPeers) => {
        if (!savedPeers) return;
        const parsed: unknown = JSON.parse(savedPeers);
        if (!Array.isArray(parsed) || !parsed.every(isSavedBlePeer)) {
          throw new Error('Saved Bluetooth connections have an invalid format.');
        }
        const peers = parsed.slice(0, MAX_SAVED_BLE_PEERS);
        savedBlePeersRef.current = peers;
        setSavedBlePeers(peers);
      })
      .catch((error) => {
        Alert.alert('Bluetooth connections unavailable', error instanceof Error ? error.message : 'Could not load saved devices.');
      })
      .finally(() => setSavedBlePeersLoaded(true));
  }, []);

  useEffect(() => {
    let active = true;
    let subscription: Battery.Subscription | undefined;

    async function readBatteryLevel() {
      try {
        const available = await Battery.isAvailableAsync();
        if (!active) return;
        if (!available) {
          setBatteryLevel(null);
          return;
        }

        const level = await Battery.getBatteryLevelAsync();
        if (!active) return;
        setBatteryLevel(level >= 0 ? Math.round(level * 100) : null);
        subscription = Battery.addBatteryLevelListener(({ batteryLevel: updatedLevel }) => {
          if (active) setBatteryLevel(updatedLevel >= 0 ? Math.round(updatedLevel * 100) : null);
        });
      } catch (error) {
        if (!active) return;
        setBatteryLevel(null);
        Alert.alert('Battery level unavailable', error instanceof Error ? error.message : 'Could not read the device battery level.');
      } finally {
        if (active) setBatteryLoading(false);
      }
    }

    void readBatteryLevel();
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  const selectedTripRoute = tripPlan?.routes[tripRouteIndex] ?? tripPlan?.routes[0] ?? null;
  const tripMapRoutes = useMemo<PlannedRoute[]>(
    () => tripPlan?.routes.map((route) => ({
      points: route.points,
      distanceM: route.distance_m,
      durationS: route.duration_s,
    })) ?? [],
    [tripPlan],
  );
  const tripMapWaypoints = useMemo(
    () => tripOrigin && tripDestination
      ? [tripOrigin, ...tripStops.flatMap((stop) => stop.place ? [stop.place] : []), tripDestination]
          .map(({ lat, lng }) => ({ lat, lng }))
      : [],
    [tripOrigin, tripStops, tripDestination],
  );

  /* navigation helpers */
  const go = useCallback((next: Screen) => setStack((st) => [...st, next]), []);
  const back = useCallback(() => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)), []);
  const tab = useCallback((next: Screen) => setStack(['home'].concat(next === 'home' ? [] : [next]) as Screen[]), []);
  const openAccidentCountdown = useCallback(() => {
    setStack((current) => current[current.length - 1] === 'accident'
      ? current
      : [...current, 'accident']);
  }, []);

  const moveTripStop = useCallback((from: number, to: number) => {
    setTripStops((current) => {
      if (to < 0 || to >= current.length || from < 0 || from >= current.length || from === to) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    clearTripResult();
  }, []);

  function removeTripStopWithUndo(index: number) {
    const stop = tripStops[index];
    if (!stop) return;
    if (pendingTripStopUndoTimer.current) clearTimeout(pendingTripStopUndoTimer.current);
    setTripStops((current) => current.filter((item) => item.id !== stop.id));
    setPendingTripStopUndo({ stop, index });
    clearTripResult();
    pendingTripStopUndoTimer.current = setTimeout(() => {
      setPendingTripStopUndo((pending) => pending?.stop.id === stop.id ? null : pending);
      pendingTripStopUndoTimer.current = null;
    }, 2000);
  }

  function undoTripStopRemoval() {
    const pending = pendingTripStopUndo;
    if (!pending) return;
    if (pendingTripStopUndoTimer.current) {
      clearTimeout(pendingTripStopUndoTimer.current);
      pendingTripStopUndoTimer.current = null;
    }
    setTripStops((current) => {
      const restored = [...current];
      restored.splice(Math.max(0, Math.min(pending.index, restored.length)), 0, pending.stop);
      return restored;
    });
    setRestoredTripStopId(pending.stop.id);
    setPendingTripStopUndo(null);
    clearTripResult();
  }

  useEffect(() => () => {
    if (pendingTripStopUndoTimer.current) clearTimeout(pendingTripStopUndoTimer.current);
    if (pendingEmergencyContactUndoTimer.current) clearTimeout(pendingEmergencyContactUndoTimer.current);
  }, []);

  async function persistSavedBlePeers(peers: SavedBlePeer[]) {
    const limitedPeers = peers.slice(0, MAX_SAVED_BLE_PEERS);
    await AsyncStorage.setItem(SAVED_BLE_PEERS_KEY, JSON.stringify(limitedPeers));
    savedBlePeersRef.current = limitedPeers;
    setSavedBlePeers(limitedPeers);
  }

  async function scanForBluetoothPeers() {
    if (savedBlePeers.length >= MAX_SAVED_BLE_PEERS) {
      Alert.alert('Connection limit reached', `You can connect up to ${MAX_SAVED_BLE_PEERS} nearby devices.`);
      return;
    }
    setBleError('');
    setNearbyBlePeers([]);
    setBleScanning(true);
    try {
      await requestNearbyBluetoothPermissions();
      await nearbyBluetooth.startScan(12_000);
      setTimeout(() => setBleScanning(false), 12_000);
    } catch (error) {
      setBleScanning(false);
      setBleError(error instanceof Error ? error.message : 'Bluetooth scan could not be started.');
    }
  }

  async function connectToBluetoothPeer(peer: NearbyBlePeer) {
    if (savedBlePeers.some((savedPeer) => savedPeer.id === peer.id)) return;
    if (savedBlePeers.length + pendingBlePeerIdsRef.current.size >= MAX_SAVED_BLE_PEERS) {
      Alert.alert('Connection limit reached', `You can connect up to ${MAX_SAVED_BLE_PEERS} nearby devices.`);
      return;
    }
    try {
      pendingBlePeerIdsRef.current.add(peer.id);
      await nearbyBluetooth.connect(peer.id);
    } catch (error) {
      pendingBlePeerIdsRef.current.delete(peer.id);
      setBleError(error instanceof Error ? error.message : 'Could not connect to that device.');
    }
  }

  async function removeBluetoothPeer(peerId: string) {
    try {
      await nearbyBluetooth.disconnect(peerId);
      await persistSavedBlePeers(savedBlePeersRef.current.filter((peer) => peer.id !== peerId));
    } catch (error) {
      setBleError(error instanceof Error ? error.message : 'Could not remove that Bluetooth device.');
    }
  }

  async function sendBroadcastMessage() {
    const message = broadcastDraft.trim();
    const connectedPeers = savedBlePeers.filter((peer) => peer.connected);
    if (!message) {
      Alert.alert('Message required', 'Type a short message asking for help.');
      return;
    }

    useEffect(() => {
      if (screen !== 'comm') return;
      if (!savedBlePeersLoaded) return;
      let active = true;
      let subscriptions: { remove: () => void }[] = [];

      const startCommunication = async () => {
        setBleStatus('starting');
        setBleError('');
        try {
          await requestNearbyBluetoothPermissions();
          if (!active) return;
          subscriptions = [
            addNearbyBluetoothListener('onBluetoothStatus', (status) => {
              if (status.ready) {
                setBleStatus('ready');
                setBleError('');
              } else {
                setBleStatus('error');
                setBleError(status.error ?? 'Bluetooth advertising failed.');
              }
            }),
            addNearbyBluetoothListener('onPeerFound', (peer) => {
              setNearbyBlePeers((currentPeers) => {
                const nextPeers = currentPeers.filter((currentPeer) => currentPeer.id !== peer.id);
                const sortedPeers = [...nextPeers, peer].sort((a, b) => b.rssi - a.rssi);
                nearbyBlePeersRef.current = sortedPeers;
                return sortedPeers;
              });
            }),
            addNearbyBluetoothListener('onPeerConnection', (connection: BlePeerConnection & { error?: string; name?: string }) => {
              if (connection.error) {
                setBleError(`Bluetooth error: ${connection.error}`);
                return;
              }
              const existing = savedBlePeersRef.current;
              const pending = pendingBlePeerIdsRef.current.has(connection.id);
              const existingPeer = existing.find((peer) => peer.id === connection.id);
              if (!connection.connected) {
                if (existingPeer) {
                  void persistSavedBlePeers(existing.map((peer) =>
                    peer.id === connection.id ? { ...peer, connected: false } : peer
                  )).catch((error) => {
                    setBleError(error instanceof Error ? error.message : 'Could not update the Bluetooth connection.');
                  });
                } else if (pending) {
                  pendingBlePeerIdsRef.current.delete(connection.id);
                  setBleError('Bluetooth connection failed. Check that the other device is still available.');
                }
                return;
              }
              if (!existingPeer && !pending) return;
              const discovered = nearbyBlePeersRef.current.find((peer) => peer.id === connection.id);
              const updatedPeer: SavedBlePeer = {
                id: connection.id,
                name: connection.name ?? discovered?.name ?? existingPeer?.name ?? 'SafePath device',
                rssi: discovered?.rssi ?? existingPeer?.rssi ?? -100,
                connected: true,
              };
              const nextPeers = existingPeer
                ? existing.map((peer) => peer.id === connection.id ? updatedPeer : peer)
                : [...existing, updatedPeer].slice(0, MAX_SAVED_BLE_PEERS);
              pendingBlePeerIdsRef.current.delete(connection.id);
              void persistSavedBlePeers(nextPeers).catch((error) => {
                setBleError(error instanceof Error ? error.message : 'Could not save this Bluetooth connection.');
              });
              if (connection.connected && pending) setPeerPickerOpen(false);
            }),
            addNearbyBluetoothListener('onMessageReceived', (message: BleReceivedMessage) => {
              const peer = savedBlePeersRef.current.find((savedPeer) => savedPeer.id === message.id);
              Alert.alert(`Help message${peer ? ` from ${peer.name}` : ''}`, message.text);
            }),
          ];
          await nearbyBluetooth.start(user?.display_name ?? name);
          if (!active) {
            await nearbyBluetooth.stop();
            return;
          }
          for (const peer of savedBlePeersRef.current) {
            try {
              await nearbyBluetooth.connect(peer.id);
            } catch (error) {
              setBleError(error instanceof Error ? error.message : `Could not reconnect to ${peer.name}.`);
            }
          }
        } catch (error) {
          if (active) {
            setBleStatus('error');
            setBleError(error instanceof Error ? error.message : 'Bluetooth communication could not be started.');
          }
        }
      };

      void startCommunication();
      return () => {
        active = false;
        subscriptions.forEach((subscription) => subscription.remove());
        if (Platform.OS === 'android') {
          void nearbyBluetooth.stop().catch(() => {
            setBleError('Bluetooth could not be stopped cleanly.');
          });
        }
        pendingBlePeerIdsRef.current.clear();
        nearbyBlePeersRef.current = [];
        setNearbyBlePeers([]);
        setBleScanning(false);
        const disconnectedPeers = savedBlePeersRef.current.map((peer) => ({ ...peer, connected: false }));
        savedBlePeersRef.current = disconnectedPeers;
        setSavedBlePeers(disconnectedPeers);
      };
    }, [screen, savedBlePeersLoaded]);
    if (connectedPeers.length === 0) {
      Alert.alert('No connected devices', 'Connect to nearby SafePath devices before broadcasting a message.');
      return;
    }
    setBroadcastSending(true);
    const results = await Promise.allSettled(
      connectedPeers.map((peer) => Promise.resolve().then(() => nearbyBluetooth.sendMessage(peer.id, message))),
    );
    setBroadcastSending(false);
    const sentCount = results.filter((result) => result.status === 'fulfilled').length;
    const failedCount = results.length - sentCount;
    setBroadcastModalOpen(false);
    setBroadcastDraft('');
    if (failedCount === 0) {
      Alert.alert('Message delivered', `Your message was delivered to ${sentCount} connected SafePath device${sentCount === 1 ? '' : 's'}.`);
    } else {
      Alert.alert('Some messages were not delivered', `Delivered to ${sentCount}; failed for ${failedCount}.`);
    }
  }

  function clearTripResult() {
    setTripPlan(null);
    setTripRouteIndex(0);
    setTripError('');
  }

  function openVehicleEditor() {
    setVehicleNumberDraft(vehicleNumber);
    setVehicleEditorOpen(true);
  }

  async function saveVehicleNumber() {
    const number = vehicleNumberDraft.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!number) {
      Alert.alert('Vehicle number required', 'Enter a vehicle registration number to save.');
      return;
    }
    if (!/^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{1,4}$/.test(number)) {
      Alert.alert('Invalid vehicle number', 'Enter a valid Indian vehicle registration number, such as KA03AB1234.');
      return;
    }
    try {
      if (user) {
        await updateAccountProfile({ vehicle_number: number });
      } else {
        await AsyncStorage.setItem(VEHICLE_NUMBER_KEY, number);
      }
      setVehicleNumber(number);
      setVehicleEditorOpen(false);
    } catch (error) {
      Alert.alert('Could not save vehicle number', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  async function saveEmergencyDetails() {
    if (phone && phone.length !== 10) {
      Alert.alert('Invalid phone number', 'Enter exactly 10 digits after the +91 country code.');
      return;
    }
    try {
      if (user) {
        const profile = await updateAccountProfile({
          display_name: name.trim() || null,
          phone_number: phone ? `${countryCode}${phone}` : null,
          emergency_details: {
            name: name.trim(),
            phone: phone ? `${countryCode}${phone}` : '',
            blood_group: bloodGroup,
            notes,
            share_info: shareInfo,
          },
        });
        applyAccountProfile(profile, user.id);
      }
      Alert.alert('Saved', 'Emergency details updated.');
      back();
    } catch (error) {
      Alert.alert('Could not save details', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  function openContactEditor() {
    setContactNameDraft('');
    setContactPhoneDraft('');
    setContactEditorOpen(true);
  }

  async function saveEmergencyContact() {
    const contactName = contactNameDraft.trim();
    const contactPhone = contactPhoneDraft.trim();
    const phoneDigits = contactPhone.replace(/\D/g, '');
    if (!contactName) {
      Alert.alert('Name required', 'Enter the contact’s name.');
      return;
    }
    if (phoneDigits.length !== 10) {
      Alert.alert('Valid phone number required', 'Enter exactly 10 digits.');
      return;
    }
    if (contactName !== sanitizeContactName(contactName)) {
      Alert.alert('Invalid contact name', 'Use only alphabets, spaces, or emoji.');
      return;
    }

    const updatedContacts = [
      ...emergencyContacts,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name: contactName, phone: phoneDigits },
    ];
    try {
      if (user) await updateAccountProfile({ emergency_contacts: updatedContacts });
      else await AsyncStorage.setItem(EMERGENCY_CONTACTS_KEY, JSON.stringify(updatedContacts));
      setEmergencyContacts(updatedContacts);
      setContactEditorOpen(false);
    } catch (error) {
      Alert.alert('Could not save contact', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  async function removeEmergencyContactWithUndo(index: number) {
    const contact = emergencyContacts[index];
    if (!contact) return;
    if (pendingEmergencyContactUndoTimer.current) clearTimeout(pendingEmergencyContactUndoTimer.current);
    const updatedContacts = emergencyContacts.filter((item) => item.id !== contact.id);
    try {
      if (user) await updateAccountProfile({ emergency_contacts: updatedContacts });
      else await AsyncStorage.setItem(EMERGENCY_CONTACTS_KEY, JSON.stringify(updatedContacts));
      setEmergencyContacts(updatedContacts);
      setPendingEmergencyContactUndo({ contact, index });
      pendingEmergencyContactUndoTimer.current = setTimeout(() => {
        setPendingEmergencyContactUndo((pending) => pending?.contact.id === contact.id ? null : pending);
        pendingEmergencyContactUndoTimer.current = null;
      }, 2000);
    } catch (error) {
      Alert.alert('Could not remove contact', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  async function undoEmergencyContactRemoval() {
    const pending = pendingEmergencyContactUndo;
    if (!pending) return;
    if (pendingEmergencyContactUndoTimer.current) {
      clearTimeout(pendingEmergencyContactUndoTimer.current);
      pendingEmergencyContactUndoTimer.current = null;
    }
    const restoredContacts = [...emergencyContacts];
    restoredContacts.splice(Math.max(0, Math.min(pending.index, restoredContacts.length)), 0, pending.contact);
    try {
      if (user) await updateAccountProfile({ emergency_contacts: restoredContacts });
      else await AsyncStorage.setItem(EMERGENCY_CONTACTS_KEY, JSON.stringify(restoredContacts));
      setEmergencyContacts(restoredContacts);
      setRestoredEmergencyContactId(pending.contact.id);
      setPendingEmergencyContactUndo(null);
    } catch (error) {
      Alert.alert('Could not restore contact', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  async function generateTrip() {
    clearTripResult();
    if (!tripOrigin) {
      setTripError('Search for and select a starting point.');
      return;
    }
    if (!tripDestination) {
      setTripError('Search for and select a destination.');
      return;
    }
    if (!vehicle) {
      setTripError('Select a vehicle type before generating a route.');
      return;
    }
    const orderedStops: TripPlace[] = [];
    for (const stop of tripStops) {
      if (!stop.place) {
        setTripError('Search for and select a location for every stop, or remove the empty stop.');
        return;
      }
      orderedStops.push(stop.place);
    }
    const locations = [tripOrigin, ...orderedStops, tripDestination];
    if (new Set(locations.map((place) => `${place.lat},${place.lng}`)).size !== locations.length) {
      setTripError('Choose a different location for each point in the trip.');
      return;
    }

    setTripLoading(true);
    try {
      const result = await api<TripPlan>('/routes/plan', {
        method: 'POST',
        body: {
          origin: tripOrigin,
          destination: tripDestination,
          stops: orderedStops,
          vehicle_type: vehicle,
          preference: routePref,
        },
      });
      if (result.routes.length === 0) throw new Error('The routing service returned no route options.');
      setTripPlan(result);
      setTripRouteIndex(0);
    } catch (error) {
      setTripError(error instanceof Error ? error.message : 'Could not generate this trip.');
    } finally {
      setTripLoading(false);
    }
  }

  /* Restore the saved account session before leaving the splash screen. */
  useEffect(() => {
    if (screen !== 'splash') return;
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const storedSession = await AsyncStorage.getItem(AUTH_SESSION_KEY);
          if (!active) return;
          if (!storedSession) {
            setStack(['login']);
            return;
          }

          let parsedSession: unknown;
          try {
            parsedSession = JSON.parse(storedSession);
          } catch {
            await AsyncStorage.removeItem(AUTH_SESSION_KEY);
            throw new Error('Saved sign-in data was invalid and has been cleared.');
          }
          if (!isAuthSession(parsedSession)) {
            await AsyncStorage.removeItem(AUTH_SESSION_KEY);
            throw new Error('Saved sign-in data was invalid and has been cleared.');
          }

          apiAccessToken = parsedSession.access_token;
          setUser(parsedSession.user);
          setStack(['home']);
        } catch (error) {
          if (!active) return;
          Alert.alert('Saved sign-in unavailable', error instanceof Error ? error.message : 'Could not restore your sign-in.');
          setStack(['login']);
        }
      })();
    }, 1500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [screen]);

  useEffect(() => {
    const openResetLink = (url: string | null | undefined) => {
      if (!url || !url.startsWith('safepath://reset-password')) return;
      const token = url.match(/[?&]token=([^&]+)/)?.[1];
      if (!token) return;
      setResetToken(decodeURIComponent(token));
      setStack(['reset-password']);
    };
    void Linking.getInitialURL().then(openResetLink);
    const subscription = Linking.addEventListener('url', ({ url }) => openResetLink(url));
    return () => subscription.remove();
  }, []);

  /* API actions */
  async function importSelectedDeviceData() {
    if (!user || !deviceProfileMigration || migrationSelection.length === 0) return;
    setMigrationBusy(true);
    let importedCount = 0;
    try {
      for (const category of migrationSelection) {
        let result: ProfileMigrationResponse;
        if (category === 'profile_photo') {
          if (!deviceProfileMigration.profilePhotoUri) continue;
          result = await uploadAccountProfilePhoto(
            deviceProfileMigration.profilePhotoUri,
            deviceProfileMigration.deviceId,
          );
        } else {
          const categoryPayload = category === 'vehicle_details'
            ? { vehicle_number: deviceProfileMigration.vehicleNumber }
            : category === 'emergency_contacts'
              ? { emergency_contacts: deviceProfileMigration.emergencyContacts }
              : { saved_places: deviceProfileMigration.savedPlaces };
          result = await api<ProfileMigrationResponse>('/users/profile/migrations', {
            method: 'POST',
            body: {
              device_id: deviceProfileMigration.deviceId,
              category,
              ...categoryPayload,
            },
          });
        }

        applyAccountProfile(result.profile, user.id);
        const storageKeys: Record<ProfileMigrationCategory, string> = {
          profile_photo: PROFILE_PHOTO_KEY,
          emergency_contacts: EMERGENCY_CONTACTS_KEY,
          vehicle_details: VEHICLE_NUMBER_KEY,
          saved_places: SAVED_PLACES_KEY,
        };
        await AsyncStorage.removeItem(storageKeys[category]);
        if (category === 'profile_photo') {
          await AsyncStorage.removeItem(PROFILE_PHOTO_PENDING_USER_KEY);
        }
        importedCount += 1;
        setDeviceProfileMigration((current) => {
          if (!current) return null;
          const remaining = current.categories.filter((item) => item !== category);
          return remaining.length > 0 ? { ...current, categories: remaining } : null;
        });
        setMigrationSelection((current) => current.filter((item) => item !== category));
      }
      setMigrationModalOpen(false);
      if (importedCount > 0) {
        Alert.alert('Device data uploaded', 'The selected data was confirmed on your account. Unselected device data was kept on this device.');
      }
    } catch (error) {
      Alert.alert('Device data not fully uploaded', error instanceof Error ? error.message : 'Please try again. Your unconfirmed device data was kept.');
    } finally {
      setMigrationBusy(false);
    }
  }

  async function login() {
    if (!email.trim() || !password) {
      Alert.alert('Missing details', 'Enter your email and password to continue.');
      return;
    }
    setLoading(true);
    try {
      const auth = await api<AuthSession>('/users/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      await persistAuthSession(auth);
      setUser(auth.user);
      setStack(['home']);
    } catch (e) {
      Alert.alert('Unable to connect', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try {
      if (apiAccessToken) await api<void>('/users/session', { method: 'DELETE' });
    } catch (error) {
      Alert.alert('Sign-out warning', error instanceof Error ? error.message : 'The server session could not be revoked.');
    } finally {
      try {
        await AsyncStorage.removeItem(AUTH_SESSION_KEY);
      } catch (error) {
        Alert.alert('Sign-out warning', error instanceof Error ? error.message : 'Saved sign-in data could not be cleared.');
      }
      apiAccessToken = null;
      setUser(null);
      setVehicleNumber('');
      setEmergencyContacts([]);
      setSavedPlaces([]);
      setProfilePhotoUri(null);
      setBloodGroup('');
      setNotes('');
      setShareInfo(true);
      setName('');
      setPhone('');
      setStack(['login']);
    }
  }

  async function requestPasswordReset() {
    if (!email.trim()) {
      Alert.alert('Email required', 'Enter the email address linked to your account.');
      return;
    }
    setLoading(true);
    try {
      await api<{ message: string }>('/users/request-password-reset', {
        method: 'POST',
        body: { email: email.trim() },
      });
      Alert.alert('Check your email', 'If an account exists for that address, we sent a password reset link.');
    } catch (error) {
      Alert.alert('Unable to send reset link', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function completePasswordReset() {
    if (!resetToken) {
      Alert.alert('Invalid link', 'This password reset link is missing its token.');
      return;
    }
    if (!resetPassword || resetPassword !== resetPasswordConfirmation) {
      Alert.alert('Passwords do not match', 'Enter the same new password in both fields.');
      return;
    }
    setLoading(true);
    try {
      const result = await api<{ message: string }>('/users/reset-password', {
        method: 'POST',
        body: {
          token: resetToken,
          password: resetPassword,
          password_confirmation: resetPasswordConfirmation,
        },
      });
      Alert.alert('Password updated', result.message, [{
        text: 'Sign in',
        onPress: () => {
          setResetPassword('');
          setResetPasswordConfirmation('');
          setResetToken('');
          setStack(['login']);
        },
      }]);
    } catch (error) {
      Alert.alert('Unable to reset password', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function shareCurrentRoute() {
    try {
      let locationToShare = sharedLocation;
      if (!locationToShare) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') {
          Alert.alert('Location permission required', 'Allow location access to share your current location.');
          return;
        }

        const position = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          15000,
          'Could not determine your current location.',
        );
        locationToShare = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          name: 'Current location',
        };
        setSharedLocation(locationToShare);
      }

      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${locationToShare.lat},${locationToShare.lng}`;
      await Share.share({
        title: locationToShare.name,
        message: mapUrl,
        url: mapUrl,
      });
    } catch (error) {
      Alert.alert('Could not share location', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  async function saveSearchedPlace() {
    if (!sharedLocation) {
      Alert.alert('Place unavailable', 'Search for a place first, then tap Save Place.');
      return;
    }

    if (savedPlaces.some((place) => place.lat === sharedLocation.lat && place.lng === sharedLocation.lng)) {
      Alert.alert('Already saved', `${sharedLocation.name} is already in your saved places.`);
      return;
    }

    const updatedPlaces = [...savedPlaces, sharedLocation];
    try {
      if (user) await updateAccountProfile({ saved_places: updatedPlaces });
      else await AsyncStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(updatedPlaces));
      setSavedPlaces(updatedPlaces);
      Alert.alert('Place saved', `${sharedLocation.name} was added to your saved places.`);
    } catch (error) {
      Alert.alert('Could not save place', error instanceof Error ? error.message : 'Please try again.');
    }
  }

  function selectNavigationVehicle() {
    setNavigationVehiclePickerOpen(true);
  }

  function openSavedPlace(place: SavedPlace) {
    setSharedLocation(place);
    setSharedRouteOrigin(null);
    setSharedRouteMode('drive');
    setSavedPlacesPickerOpen(false);
    go('navigate');
  }

  async function signUp() {
    if (!name.trim() || !email.trim()) {
      Alert.alert('Missing details', 'Enter your name and email to create an account.');
      return;
    }
    if (phone && phone.length !== 10) {
      Alert.alert('Invalid phone number', 'Enter exactly 10 digits. The +91 country code will be added automatically.');
      return;
    }
    const commonPasswords = new Set(['123!', '12345678', 'password', 'password1!', 'password123!', '12345678aa!', '123456789aa!', 'qwerty123!', 'letmein1!', 'admin123!', 'welcome1!', 'iloveyou1!', 'abc12345!', 'changeme1!', 'passw0rd!', 'monkey123!', 'dragon123!', 'sunshine1!', 'football1!', 'safepath1!']);
    const hasAllowedSpecialCharacter = /[@#$%!*]/.test(password);
    if (password.length < 8 || password.length > 64 || /\s/.test(password)
      || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)
      || !hasAllowedSpecialCharacter || commonPasswords.has(password.toLowerCase())) {
      Alert.alert('Password does not meet requirements', 'Choose a password that satisfies every listed rule.');
      return;
    }
    if (password !== passwordConfirmation) {
      Alert.alert('Passwords do not match', 'Enter the same password in both password fields.');
      return;
    }
    setLoading(true);
    try {
      const auth = await api<AuthSession>('/users', {
        method: 'POST',
        body: {
          email: email.trim(),
          display_name: name.trim(),
          phone_number: phone ? `${countryCode}${phone}` : null,
          auth_provider: 'mobile',
          password,
          password_confirmation: passwordConfirmation,
        },
      });
      await persistAuthSession(auth);
      setUser(auth.user);
      setStack(['home']);
    } catch (error) {
      Alert.alert('Could not create account', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function loadCommunityReports() {
    setCommunityLoading(true);
    setCommunityError('');
    try {
      const reports = await api<CommunityReport[]>('/reports?validated_only=false&limit=100');
      setCommunityReports(reports);
    } catch (error) {
      setCommunityError(error instanceof Error ? error.message : 'Could not load community reports.');
    } finally {
      setCommunityLoading(false);
    }

  }

  async function deleteSelectedCommunityReports() {
    if (!user?.id || selectedReportIds.length === 0) return;
    const selectedReports = communityReports.filter((report) =>
      selectedReportIds.includes(report.id) && report.user_id === user.id
    );
    if (selectedReports.length === 0) {
      Alert.alert('No reports selected', 'Select one of your reports to delete.');
      return;
    }
    Alert.alert(
      'Delete selected reports?',
      `This will permanently delete ${selectedReports.length} report${selectedReports.length === 1 ? '' : 's'} and any attached images.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await Promise.all(selectedReports.map((report) =>
                  api(`/reports/${report.id}?user_id=${encodeURIComponent(user.id)}`, { method: 'DELETE' })
                ));
                setSelectedReportIds([]);
                setReportSelectionMode(false);
                await loadCommunityReports();
              } catch (error) {
                Alert.alert('Delete failed', error instanceof Error ? error.message : 'Some reports could not be deleted.');
              }
            })();
          },
        },
      ],
    );
  }

  async function captureReportPhoto(source: 'camera' | 'gallery') {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera permission required', 'Allow camera access to capture a hazard photograph.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.75, allowsEditing: true });
      if (!result.canceled) setReportPhotoUri(result.assets[0].uri);
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Gallery permission required', 'Allow photo access to choose a hazard photograph.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75, allowsEditing: true });
    if (!result.canceled) setReportPhotoUri(result.assets[0].uri);
  }

  async function chooseProfilePhoto(source: 'camera' | 'gallery') {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Camera permission required', 'Allow camera access to take a profile photo.');
          return;
        }
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Gallery permission required', 'Allow photo access to choose a profile photo.');
          return;
        }
      }

      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.85,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.85,
          });

      if (result.canceled) return;
      const uri = result.assets[0]?.uri;
      if (!uri) {
        Alert.alert('Profile photo unavailable', 'The selected image could not be read.');
        return;
      }
      if (user) {
        const profile = await uploadAccountProfilePhoto(uri);
        applyAccountProfile(profile, user.id);
      } else {
        await AsyncStorage.setItem(PROFILE_PHOTO_KEY, uri);
        setProfilePhotoUri(uri);
      }
    } catch (error) {
      Alert.alert('Profile photo failed', error instanceof Error ? error.message : 'Could not save your profile photo.');
    }
  }

  function removeProfilePhoto() {
    Alert.alert('Remove profile photo?', 'Your initials will be shown instead.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              if (user) {
                const profile = await api<AccountProfile>('/users/profile/photo', { method: 'DELETE' });
                applyAccountProfile(profile, user.id);
              } else {
                await AsyncStorage.removeItem(PROFILE_PHOTO_KEY);
                setProfilePhotoUri(null);
              }
            } catch (error) {
              Alert.alert('Profile photo failed', error instanceof Error ? error.message : 'Could not remove your profile photo.');
            }
          })();
        },
      },
    ]);
  }

  function openProfilePhotoActions() {
    setProfilePhotoActionsOpen(true);
  }

  async function openReportForm() {
    setReportPhotoUri(null);
    setReportDescription('');
    setReportType('pothole');
    setReportLocation(null);
    setReportFormOpen(true);
    const locationPermission = await withTimeout(
      Location.requestForegroundPermissionsAsync(),
      15000,
      'Location permission request timed out.',
    );
    if (locationPermission.status !== 'granted') {
      Alert.alert('Location permission required', 'The report can be submitted without GPS, but location accuracy will be reduced.');
      return;
    }
    const position = await Location.getCurrentPositionAsync({});
    setReportLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
  }

  async function submitCommunityReport() {
    setReportSubmitting(true);
    try {
      const permission = await withTimeout(
        Location.requestForegroundPermissionsAsync(),
        15000,
        'Location permission request timed out.',
      );
      if (permission.status !== 'granted') {
        throw new Error('Allow location access before submitting the report.');
      }
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }),
        15000,
        'Could not determine your current location.',
      );
      const currentLocation = { lat: position.coords.latitude, lng: position.coords.longitude };
      setReportLocation(currentLocation);

      let mediaUrl: string | null = null;
      if (reportPhotoUri) {
        const formData = new FormData();
        const photoFile = new File(reportPhotoUri);
        formData.append('file', photoFile);
        const upload = await fetch(`${API_URL}/reports/upload`, { method: 'POST', body: formData });
        if (!upload.ok) throw new Error(await upload.text() || 'Photo upload failed.');
        mediaUrl = (await upload.json()).media_url;
      }

      await api('/reports', {
        method: 'POST',
        body: {
          user_id: user?.id ?? null,
          incident_type: reportType,
          severity: reportType === 'accident' ? 'high' : reportType === 'traffic_jam' ? 'medium' : 'medium',
          lat: currentLocation.lat,
          lng: currentLocation.lng,
          description: reportDescription.trim() || null,
          media_url: mediaUrl,
        },
      });
      setReportFormOpen(false);
      Alert.alert('Report submitted', 'Your community report has been submitted for validation.');
      await loadCommunityReports();
    } catch (error) {
      Alert.alert('Submission failed', error instanceof Error ? error.message : 'Could not submit the report.');
    } finally {
      setReportSubmitting(false);
    }
  }

  async function saveRoute() {
    if (!user) {
      Alert.alert('Sign in required', 'Please log in to save routes.');
      return;
    }
    if (!selectedTripRoute || !tripOrigin || !tripDestination) {
      Alert.alert('Route unavailable', 'Generate a route before saving it.');
      return;
    }
    setLoading(true);
    try {
      const savedRoute = await api<SavedRoute>('/routes', {
        method: 'POST',
        body: {
          user_id: user.id,
          origin_name: tripOrigin.name,
          destination_name: tripDestination.name,
          distance_km: selectedTripRoute.distance_m / 1000,
          duration_minutes: selectedTripRoute.duration_s / 60,
          safety_score: selectedTripRoute.safety_score === null ? 0 : selectedTripRoute.safety_score / 20,
          route_type: routePref,
          provider: 'osrm',
          is_saved: true,
        },
      });
      setSavedRoutes((routes) => [savedRoute, ...routes]);
      Alert.alert('Route saved', `${tripDestination.name} has been added to your trips.`);
    } catch (e) {
      Alert.alert('Could not save route', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function openSavedRouteOnMap(route: SavedRoute, mode: 'drive' | 'preview') {
    if (savedRouteOpeningId !== null) return;
    setSavedRouteOpeningId(route.id);
    try {
      const destinationMatches = await api<TripPlace[]>(
        `/routes/places/search?q=${encodeURIComponent(route.destination_name)}`,
      );
      const destination = destinationMatches[0];
      if (!destination) {
        throw new Error(`Could not find the saved destination "${route.destination_name}".`);
      }

      let origin: TripPlace;
      if (mode === 'preview') {
        const originMatches = await api<TripPlace[]>(
          `/routes/places/search?q=${encodeURIComponent(route.origin_name)}`,
        );
        const savedOrigin = originMatches[0];
        if (!savedOrigin) {
          throw new Error(`Could not find the saved starting point "${route.origin_name}".`);
        }
        origin = savedOrigin;
      } else {
        const permission = await withTimeout(
          Location.requestForegroundPermissionsAsync(),
          15000,
          'Location permission request timed out.',
        );
        if (permission.status !== 'granted') {
          throw new Error('Allow location access to drive to the saved destination.');
        }
        const position = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }),
          15000,
          'Could not determine your current location.',
        );
        origin = {
          name: 'Current location',
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
      }

      setSharedLocation(destination);
      setSharedRouteOrigin(origin);
      setSharedRouteMode(mode);
      setNavigationMapSession((session) => session + 1);
      setStack(['home', 'navigate']);
    } catch (error) {
      Alert.alert(
        'Could not open saved route',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setSavedRouteOpeningId(null);
    }
  }

  function askHowToOpenSavedRoute(route: SavedRoute) {
    Alert.alert(
      'Open saved route',
      `${route.origin_name} → ${route.destination_name}\n\nDrive starts from your current location. Show on Map previews the saved route endpoints.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Show on Map', onPress: () => { void openSavedRouteOnMap(route, 'preview'); } },
        { text: 'Drive', onPress: () => { void openSavedRouteOnMap(route, 'drive'); } },
      ],
    );
  }

  async function deleteSavedRoute(route: SavedRoute) {
    if (!user?.id) {
      Alert.alert('Sign in required', 'Please sign in before deleting saved routes.');
      return;
    }
    if (savedRouteDeletingId !== null) return;
    setSavedRouteDeletingId(route.id);
    try {
      await api<void>(`/routes/${route.id}`, { method: 'DELETE' });
      setSavedRoutes((routes) => routes.filter((savedRoute) => savedRoute.id !== route.id));
    } catch (error) {
      Alert.alert('Delete failed', error instanceof Error ? error.message : 'Could not delete the saved route.');
    } finally {
      setSavedRouteDeletingId(null);
    }
  }

  function askDeleteSavedRoute(route: SavedRoute) {
    Alert.alert(
      'Delete saved route?',
      `This will permanently delete the route from ${route.origin_name} to ${route.destination_name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => { void deleteSavedRoute(route); },
        },
      ],
    );
  }

  async function triggerSos(trigger: 'manual' | 'accident' = 'manual') {
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in before activating SOS.');
      return;
    }
    setLoading(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        throw new Error('Location permission is required to activate SOS and share your location.');
      }
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }),
        15000,
        'Could not determine your current location.',
      );
      const currentLocation = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      };
      setSosLocation(currentLocation);
      await withTimeout(
        api('/sos', {
          method: 'POST',
          body: {
            user_id: user.id,
            latitude: currentLocation.lat,
            longitude: currentLocation.lng,
            trigger,
            message: trigger === 'accident' ? 'Possible accident detected.' : 'Emergency SOS activated from SafePath AI.',
          },
        }),
        15000,
        'The emergency server did not respond. Please try again.',
      );
      const mapLink = `https://www.google.com/maps/search/?api=1&query=${currentLocation.lat},${currentLocation.lng}`;
      const recipients = emergencyContacts
        .map((contact) => {
          const digits = contact.phone.replace(/\D/g, '');
          return digits.length === 10 ? `+91${digits}` : contact.phone;
        })
        .filter(Boolean);
      if (!recipients.length) {
        Alert.alert('SOS activated', `Your emergency alert was sent, but no emergency contacts are saved.\n\n${mapLink}`);
        return;
      }
      const message = [
        'Emergency SOS from SafePath AI.',
        'Please contact me or emergency services immediately.',
        `Location: ${mapLink}`,
      ].join('\n');
      if (Platform.OS === 'android') {
        let nativeSmsAvailable = false;
        try {
          const smsPermission = await withTimeout(
            PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS, {
              title: 'Send emergency SMS',
              message: 'SafePath AI needs permission to send the SOS location directly to your emergency contacts.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
            }),
            5000,
            'SMS permission request timed out.',
          );
          nativeSmsAvailable = smsPermission === PermissionsAndroid.RESULTS.GRANTED;
        } catch {
          nativeSmsAvailable = false;
        }
        if (nativeSmsAvailable) {
          try {
            await Promise.all(recipients.map((recipient) => withTimeout(
              SafePathSms.sendSms(recipient, message),
              10000,
              'Native SMS sending timed out.',
            )));
            Alert.alert('SOS activated', `Emergency SMS sent to ${recipients.length} contact${recipients.length === 1 ? '' : 's'}.\n\n${mapLink}`);
            return;
          } catch (error) {
            if (!(error instanceof Error)
              || (!error.message.includes('Cannot find native module') && !error.message.includes('timed out'))) {
              throw error;
            }
          }
        }
      }
      const smsUrl = `sms:${recipients.join(',')}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(message)}`;
      if (!(await Linking.canOpenURL(smsUrl))) {
        throw new Error('No SMS application is available to notify your emergency contacts.');
      }
      await Linking.openURL(smsUrl);
      Alert.alert('SOS activated', `Emergency SMS prepared for ${recipients.length} contact${recipients.length === 1 ? '' : 's'}.\n\n${mapLink}`);
    } catch (e) {
      Alert.alert('SOS could not be sent', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  /* community reports */
  useEffect(() => {
    if (screen === 'community') loadCommunityReports();
  }, [screen]);

  /* accident countdown */
  useEffect(() => {
    if (screen !== 'accident') return;
    setCountdown(10);
    const id = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(id);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [screen]);

  useEffect(() => {
    if (screen === 'accident' && countdown === 0) {
      triggerSos('accident');
      setStack(['home']);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown, screen]);

  const displayName = user?.display_name?.trim() || user?.email.split('@')[0] || 'Profile';
  const initials = useMemo(() => displayName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(), [displayName]);

  /* ───────────── Screens ───────────── */
  function renderSplash() {
    return (
      <View style={[s.center, { flex: 1, paddingTop: 110 }]}>
        <ShieldCheck color={C.blue} size={72} strokeWidth={1.7} />
        <Text style={s.brand}>SafePath AI</Text>
        <Text style={s.tagline}>Emergency support and{'\n'}navigation</Text>
        <ActivityIndicator color={C.blueLight} style={{ marginTop: 40 }} />
      </View>
    );
  }

  function renderLogin() {
    const commonPasswords = new Set(['123!', '12345678', 'password', 'password1!', 'password123!', '12345678aa!', '123456789aa!', 'qwerty123!', 'letmein1!', 'admin123!', 'welcome1!', 'iloveyou1!', 'abc12345!', 'changeme1!', 'passw0rd!', 'monkey123!', 'dragon123!', 'sunshine1!', 'football1!', 'safepath1!']);
    const passwordRules = [
      ['At least 8 characters', password.length >= 8],
      ['No more than 64 characters', password.length <= 64],
      ['At least one uppercase letter (A–Z)', /[A-Z]/.test(password)],
      ['At least one lowercase letter (a–z)', /[a-z]/.test(password)],
      ['At least one number (0–9)', /[0-9]/.test(password)],
      ['At least one of @ # $ % ! *', /[@#$%!*]/.test(password)],
      ['No spaces', !/\s/.test(password)],
      ['Not a common password', !commonPasswords.has(password.toLowerCase())],
      ['Confirmation matches', passwordConfirmation.length > 0 && password === passwordConfirmation],
    ] as const;
    return (
      <View>
        <View style={[s.center, { paddingTop: 30, paddingBottom: 14 }]}>
          <ShieldCheck color={C.blue} size={52} strokeWidth={1.7} />
          <Text style={s.h1}>{signUpMode ? 'Create Account' : 'Welcome Back!'}</Text>
          <Text style={s.white12}>{signUpMode ? 'Enter your details to get started' : 'Login to continue'}</Text>
        </View>
        {signUpMode ? (
          <>
            <Field label="Full Name" value={name} onChangeText={setName} placeholder="Your name" icon="☺" />
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" icon="✉" keyboardType="email-address" />
            <CountryPhoneField label="Phone (optional)" countryCode={countryCode} onCountryCodeChange={setCountryCode} value={phone} onChangeText={setPhone} />
            <Field label="Password" value={password} onChangeText={setPassword} placeholder="Set a password" icon="🔒" secure maxLength={64} />
            <Field label="Confirm password" value={passwordConfirmation} onChangeText={setPasswordConfirmation} placeholder="Enter password again" icon="🔒" secure maxLength={64} />
            <View style={{ marginTop: 10 }}>
              {passwordRules.map(([rule, passed]) => (
                <View key={rule} style={s.passwordRule}>
                  {passed ? <Check color={C.green} size={14} strokeWidth={2} /> : <View style={s.passwordRuleDot} />}
                  <Text style={[s.muted, { color: passed ? C.green : C.muted, fontSize: 12 }]}>{rule}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <Field value={email} onChangeText={setEmail} placeholder="Email" icon="✉" keyboardType="email-address" />
            <Field value={password} onChangeText={setPassword} placeholder="Password" icon="🔒" secure />
            <Text style={s.link} onPress={requestPasswordReset}>Forgot Password?</Text>
          </>
        )}
        <Btn
          title={loading ? (signUpMode ? 'Creating…' : 'Connecting…') : signUpMode ? 'Create Account' : 'Login'}
          onPress={signUpMode ? signUp : login}
          disabled={loading}
        />
        {!signUpMode ? (
          <>
            <Text style={[s.muted, { textAlign: 'center', marginVertical: 18 }]}>or continue with</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Btn title="G  Google" outline onPress={() => Alert.alert('Google sign-in', 'Connect your Google OAuth provider here.')} /></View>
              <View style={{ flex: 1 }}><Btn title="Phone" icon="📞" outline onPress={() => Alert.alert('Phone sign-in', 'Connect your OTP provider here.')} /></View>
            </View>
            <Btn title="Continue as Guest" outline onPress={() => setStack(['home'])} />
          </>
        ) : null}
        <Text style={[s.white12, { textAlign: 'center', marginTop: 40 }]}>
            {signUpMode ? 'Already have an account? ' : "Don't have an account? "}
            <Text
              style={{ color: C.blueLight }}
              onPress={() => {
                const enteringSignUp = !signUpMode;
                setPassword('');
                setPasswordConfirmation('');
                if (enteringSignUp) {
                  setName('');
                  setPhone('');
                }

                setSignUpMode(enteringSignUp);
              }}
            >
              {signUpMode ? 'Log in' : 'Sign up'}
            </Text>
        </Text>
      </View>
    );
  }

  function renderResetPassword() {
    return (
      <View>
        <View style={[s.center, { paddingTop: 30, paddingBottom: 14 }]}>
          <ShieldCheck color={C.blue} size={52} strokeWidth={1.7} />
          <Text style={s.h1}>Reset Password</Text>
          <Text style={s.white12}>Choose a new password for your account</Text>
        </View>
        <Field label="New password" value={resetPassword} onChangeText={setResetPassword} placeholder="New password" icon="🔒" secure maxLength={64} />
        <Field label="Confirm password" value={resetPasswordConfirmation} onChangeText={setResetPasswordConfirmation} placeholder="Enter password again" icon="🔒" secure maxLength={64} />
        <Btn title={loading ? 'Updating…' : 'Update Password'} onPress={completePasswordReset} disabled={loading} />
        <Btn title="Back to Login" outline onPress={() => setStack(['login'])} />
      </View>
    );
  }

  function renderHome() {
    return (
      <View style={{ paddingTop: 18 }}>
        <View style={s.rowBetween}>
          <View style={s.greetingBlock}>
            <Pressable
              style={s.homeAvatar}
              onPress={() => tab('profile')}
              accessibilityRole="button"
              accessibilityLabel="Open profile"
            >
              {profilePhotoUri ? (
                <Image source={{ uri: profilePhotoUri }} style={s.homeAvatarImage} resizeMode="cover" />
              ) : (
                <Text style={s.homeAvatarText}>{initials}</Text>
              )}
            </Pressable>
            <View>
            <Text style={s.greeting}>Hello, {displayName.split(' ')[0]}</Text>
            <Text style={s.muted}>Drive Safe, Stay Safe</Text>
            </View>
          </View>
          <Pressable
            onPress={() => tab('community')}
            style={s.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Open alerts"
          >
            <Bell color={C.white} size={20} strokeWidth={1.8} />
          </Pressable>
        </View>
        <Pressable style={s.search} onPress={() => go('navigate')}>
          <View style={s.searchContent}>
            <Search color={C.muted} size={18} strokeWidth={1.8} />
            <Text style={s.muted}>Where do you want to go?</Text>
          </View>
        </Pressable>

        <View style={s.hero}>
          <View style={{ flex: 1 }}>
            <Text style={s.heroTitle}>Trip Planner</Text>
            <Text style={s.heroSub}>Build a route from your selected places</Text>
            <Pressable style={s.heroBtn} onPress={() => go('trip')}><Text style={s.heroBtnText}>Plan Trip</Text></Pressable>
          </View>
          <Car color={C.muted} size={38} strokeWidth={1.6} />
        </View>

        <View style={s.tileRow}>
          {[['🧭', 'Navigation', 'navigate'], ['🗒️', 'Trip Planner', 'trip'], ['⚙️', 'Nearby services', 'nearby']].map(([i, l, t]) => (
            <Pressable key={l} style={s.tile} onPress={() => go(t as Screen)}>
              <LineGlyph name={i} size={24} color={C.muted} />
              <Text style={s.tileLabel}>{l}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable style={s.comms} onPress={() => go('comm')}>
          <LineGlyph name="📶" size={24} color={C.blue} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.rowTitle}>Communication</Text>
            <Text style={s.muted}>Connected</Text>
            <Text style={s.muted}>6 Peers Nearby</Text>
          </View>
          <LineGlyph name="🛜" size={20} />
        </Pressable>

        <Section>Recent Trips</Section>
        <Text style={s.muted}>No saved trips yet. Generated routes you save will appear here.</Text>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <View style={{ flex: 1 }}><Btn title="Offline Maps" outline small onPress={() => go('offline')} /></View>
          <View style={{ flex: 1 }}><Btn title="Simulate Accident" outline small onPress={() => go('accident')} /></View>
        </View>
      </View>
    );
  }

  function renderNavigate(variant: 1 | 2) {
    const navigationVehicleIcon: Record<TripVehicle, string> = {
      bike: '🏍️',
      car: '🚗',
      ev: '🔌',
      bus: '🚌',
    };
    const distanceText = routeSummary
      ? routeSummary.distanceM >= 1000
        ? `${(routeSummary.distanceM / 1000).toFixed(1)} km`
        : `${Math.round(routeSummary.distanceM)} m`
      : 'Searching route';
    const durationMinutes = routeSummary ? Math.max(1, Math.round(routeSummary.durationS / 60)) : null;
    const durationText = durationMinutes === null
      ? 'Calculating'
      : durationMinutes >= 60
        ? `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`
        : `${durationMinutes}m`;
    const arrivalText = routeSummary
      ? new Date(Date.now() + routeSummary.durationS * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Calculating';

    return (
      <View style={s.navigationMapContainer}>
        <MapMock
          key={navigationMapSession}
          variant={variant}
          hazards={variant === 2}
          onAccidentDetected={openAccidentCountdown}
          accidentDetectionEnabled={
            autoAccidentDetectionPreferenceLoaded
            && autoAccidentDetectionEnabled
            && sharedRouteMode !== 'preview'
          }
          routePanelBottomInset={132}
          mapControlsBottomInset={112}
          initialCenter={
            sharedRouteOrigin
              ? { lat: sharedRouteOrigin.lat, lng: sharedRouteOrigin.lng }
              : sharedLocation
                ? { lat: sharedLocation.lat, lng: sharedLocation.lng }
                : undefined
          }
          initialOrigin={sharedRouteOrigin ?? undefined}
          destination={sharedLocation ? { lat: sharedLocation.lat, lng: sharedLocation.lng } : null}
          nearbyPlaces={nearbyPlaces}
          onDestinationChange={(point, name) => {
            setSharedLocation({ ...point, name: name ?? 'Selected location' });
            setSharedRouteOrigin(null);
            setSharedRouteMode('drive');
          }}
          onRouteSummary={setRouteSummary}
          vehicleType={navigationVehicle}
        />

        <NavigationBottomSheet
          durationText={durationText}
          distanceText={distanceText}
          arrivalText={arrivalText}
          vehicleLabel={navigationVehicleIcon[navigationVehicle]}
          onHome={() => tab('home')}
          onExit={() => {
            setSharedLocation(null);
            setSharedRouteOrigin(null);
            setSharedRouteMode(null);
            setNearbyPlaces([]);
            setRouteSummary(null);
            setNavigationMapSession((session) => session + 1);
          }}
          onRouteInfo={() => go('route')}
          onVehicle={selectNavigationVehicle}
          onShare={() => { void shareCurrentRoute(); }}
          onSavePlace={saveSearchedPlace}
        />
      </View>
    );
  }

  function renderTrip() {
    return (
      <>
        <Section>Starting Point — Place A</Section>
        <TripPlaceField
          label="Starting point"
          value={tripOrigin}
          onChange={(place) => { setTripOrigin(place); clearTripResult(); }}
        />
        <Section>Intermediate Stops</Section>
        {tripStops.length > 1 ? <Text style={s.tripReorderHint}>Hold and drag a stop to change its priority.</Text> : null}
        {tripStops.map((stop, index) => (
          <React.Fragment key={stop.id}>
            {pendingTripStopUndo?.index === index
              ? <TripStopUndoStrip message="Stop removed" onUndo={undoTripStopRemoval} />
              : null}
            <SwipeableTripStop
              index={index}
              enabled={tripStops.length > 1}
              onMove={moveTripStop}
              onDelete={removeTripStopWithUndo}
              restored={restoredTripStopId === stop.id}
            >
              <TripPlaceField
                label={`Stop ${index + 1}`}
                value={stop.place}
                onChange={(place) => {
                  setTripStops((current) => current.map((item) => item.id === stop.id ? { ...item, place } : item));
                  clearTripResult();
                }}
              />
            </SwipeableTripStop>
          </React.Fragment>
        ))}
        {pendingTripStopUndo && pendingTripStopUndo.index >= tripStops.length
          ? <TripStopUndoStrip message="Stop removed" onUndo={undoTripStopRemoval} />
          : null}
        <Pressable
          style={s.addBtn}
          onPress={() => {
            setTripStops((current) => [...current, { id: nextTripStopId++, place: null }]);
            clearTripResult();
          }}
        >
          <View style={s.btnContent}><Plus color={C.blue} size={18} /><Text style={s.linkActionText}>Add stop</Text></View>
        </Pressable>
        <Section>Destination — Place B</Section>
        <TripPlaceField
          label="Destination"
          value={tripDestination}
          onChange={(place) => { setTripDestination(place); clearTripResult(); }}
        />

        <Section>Vehicle Type</Section>
        <View style={s.vehicleGrid}>
          {([
            ['🏍️', 'Bike', 'bike'],
            ['🚗', 'Car', 'car'],
            ['🔌', 'EV', 'ev'],
            ['🚌', 'Bus', 'bus'],
          ] as const).map(([icon, label, value]) => (
            <Pressable
              key={value}
              onPress={() => { setVehicle(value); clearTripResult(); }}
              style={[s.tripChoice, vehicle === value && s.tripChoiceActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: vehicle === value }}
            >
              <LineGlyph name={icon} size={22} color={C.muted} />
              <Text style={s.white12}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Section>Route Preference</Section>
        <View style={s.preferenceGrid}>
          {([
            ['best', 'Best', 'Balances distance, provider duration, and available hazard data.'],
            ['safest', 'Safest', 'Ranks using active reported hazard exposure when data exists.'],
            ['fuel_saver', 'Fuel Saver', 'Ranks shorter distance first; cost data is not configured.'],
            ['less_traffic', 'Less Traffic', 'Ranks provider duration; live traffic is unavailable.'],
          ] as const).map(([value, label, description]) => (
            <Pressable
              key={value}
              onPress={() => { setRoutePref(value); clearTripResult(); }}
              style={[s.preferenceChoice, routePref === value && s.tripChoiceActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: routePref === value }}
            >
              <Text style={[s.rowTitle, { color: routePref === value ? C.blueLight : C.white }]}>{label}</Text>
              <Text style={s.mini}>{description}</Text>
            </Pressable>
          ))}
        </View>

        {tripError ? <Text style={s.tripError}>{tripError}</Text> : null}
        {tripLoading ? <ActivityIndicator color={C.blueLight} style={{ marginTop: 16 }} /> : null}
        <Btn title={tripLoading ? 'Generating Route…' : 'Generate Route'} disabled={tripLoading} onPress={generateTrip} />

        {tripPlan && selectedTripRoute && tripOrigin && tripDestination ? (
          <>
            <Section>Selected Route — {tripRouteIndex === 0 ? 'Recommended' : `Alternative ${tripRouteIndex}`} · {tripPlan.provider}</Section>
            <View style={s.tripMap}>
              <LiveMap
                apiUrl={API_URL}
                style={{ height: 320 }}
                dark={isDarkMode}
                showSearch={false}
                showRoutePanel={false}
                initialCenter={{ lat: tripOrigin.lat, lng: tripOrigin.lng }}
                destination={{ lat: tripDestination.lat, lng: tripDestination.lng }}
                plannedRoutes={tripMapRoutes}
                plannedWaypoints={tripMapWaypoints}
                selectedRouteIndex={tripRouteIndex}
              />
            </View>
            <View style={[s.group, { padding: 14 }]}>
              <Text style={s.rowTitle}>Trip Summary</Text>
              <Text style={s.muted}>Total distance: {formatTripDistance(selectedTripRoute.distance_m)}</Text>
              <Text style={s.muted}>Estimated time: {formatTripDuration(selectedTripRoute.duration_s)}</Text>
              <Text style={s.muted}>
                {vehicle === 'ev' ? 'Estimated energy / charging cost: ' : 'Estimated fuel / cost: '}
                {selectedTripRoute.estimated_cost === null
                  ? vehicle === 'ev' && selectedTripRoute.energy_kwh !== null
                    ? `${selectedTripRoute.energy_kwh.toFixed(1)} kWh; charging cost unavailable`
                    : selectedTripRoute.fuel_litres !== null
                      ? `${selectedTripRoute.fuel_litres.toFixed(1)} L; cost unavailable`
                      : 'Unavailable'
                  : `₹${selectedTripRoute.estimated_cost.toFixed(2)} (estimate)`}
              </Text>
              <Text style={s.muted}>
                Hazard score: {selectedTripRoute.safety_score === null ? 'Unavailable — no active hazard data' : `${selectedTripRoute.safety_score}/100`}
              </Text>
              <Text style={[s.mini, { marginTop: 8 }]}>{tripPlan.ranking_note}</Text>
              <Text style={s.mini}>{tripPlan.estimation_note}</Text>
            </View>
            <Section>Route Alternatives</Section>
            {tripPlan.routes.map((route, index) => (
              <Pressable
                key={`${route.rank}-${index}`}
                onPress={() => setTripRouteIndex(index)}
                style={[s.routeOption, tripRouteIndex === index && s.tripChoiceActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: tripRouteIndex === index }}
              >
                <Text style={s.rowTitle}>{index === 0 ? 'Recommended' : `Alternative ${index}`}</Text>
                <Text style={s.muted}>{formatTripDistance(route.distance_m)} · {formatTripDuration(route.duration_s)}</Text>
              </Pressable>
            ))}
            <Btn title="Route Details" outline onPress={() => go('route')} />
          </>
        ) : null}
      </>
    );
  }

  function renderSos() {
    return (
      <>
        <Pressable onPress={() => triggerSos('manual')} style={s.sosOuter}>
          <View style={s.sosInner}>
            <Text style={s.sosText}>SOS</Text>
            <Text style={[s.white12, { color: C.bg }]}>Tap to activate</Text>
          </View>
        </Pressable>
        <Text style={[s.muted, { textAlign: 'center', marginVertical: 14 }]}>Share live location and{'\n'}alert your contacts</Text>

        <View style={s.group}>
          <View style={[s.rowBetween, { padding: 14 }]}>
            <Text style={s.rowTitle}>Battery Level</Text>
            <Text style={{ color: C.orange, fontWeight: '700' }}>
              {batteryLoading ? 'Checking…' : batteryLevel === null ? 'Unavailable' : `${batteryLevel}%`}
            </Text>
          </View>
          <Row
            icon="📍"
            title="Live Location Sharing"
            value={sosLocation ? `${sosLocation.lat.toFixed(5)}, ${sosLocation.lng.toFixed(5)}` : 'Ready after SOS'}
            valueColor={sosLocation ? C.green : C.orange}
          />
          {contactsLoading ? (
            <Row icon="👤" title="Emergency contacts" value="Loading…" last />
          ) : emergencyContacts.length ? (
            emergencyContacts.map((contact, index) => (
              <Row
                key={contact.id}
                icon="👤"
                title={contact.name}
                value={contact.phone}
                last={index === emergencyContacts.length - 1}
              />
            ))
          ) : (
            <Row icon="👤" title="No emergency contacts added" last />
          )}
        </View>
        <Pressable style={s.addBtn} onPress={openContactEditor}><View style={s.btnContent}><Plus color={C.blue} size={18} /><Text style={s.linkActionText}>Add contact</Text></View></Pressable>

        <View style={s.tileRow}>
          {[['🏥', 'Emergency Contacts'], ['👮', 'Police station'], ['🚑', 'Ambulance']].map(([i, l]) => (
            <Pressable key={l} style={s.tile} onPress={() => Alert.alert(l, 'Calling nearest service…')}>
              <LineGlyph name={i} size={24} color={C.muted} />
              <Text style={s.tileLabel}>{l}</Text>
            </Pressable>
          ))}
        </View>
        <SlideToConfirm disabled={loading} onConfirm={() => triggerSos('manual')} />
      </>
    );
  }

  function renderComm() {
    const signalStrength = (rssi: number) => rssi >= -60
      ? { label: 'Strong', color: C.green }
      : rssi >= -75
        ? { label: 'Medium', color: C.yellow }
        : { label: 'Weak', color: C.red };
    return (
      <>
        <View style={s.comms}>
          <LineGlyph name="📶" size={24} color={C.blue} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.rowTitle}>Bluetooth Help Network</Text>
            <Text style={s.muted}>{bleStatus === 'ready' ? 'Advertising and ready' : bleStatus === 'starting' ? 'Starting Bluetooth…' : 'Bluetooth unavailable'}</Text>
            <Text style={s.muted}>{savedBlePeers.filter((peer) => peer.connected).length} connected · {savedBlePeers.length}/{MAX_SAVED_BLE_PEERS} saved</Text>
          </View>
          <LineGlyph name="ᛒ" size={20} />
        </View>
        <View style={[s.group, { padding: 14, marginTop: 12 }]}>
          <Text style={s.rowTitle}>My Status</Text>
          <View style={[s.rowBetween, { marginTop: 8 }]}>
            <View style={s.statusLabelRow}>
              <View style={[s.statusDot, { backgroundColor: bleStatus === 'ready' ? C.green : C.orange }]} />
              <Text style={{ color: bleStatus === 'ready' ? C.green : C.orange, fontFamily: FONT, fontSize: TYPE.bodySmall }}>
                {bleStatus === 'ready' ? 'Available to SafePath devices nearby' : bleStatus === 'starting' ? 'Connecting…' : 'Not available'}
              </Text>
            </View>
            <Text style={s.white12}>
              Battery: {batteryLoading ? 'Checking…' : batteryLevel === null ? 'Unavailable' : `${batteryLevel}%`}
            </Text>
          </View>
        </View>
        <Section>Nearby SafePath Devices</Section>
        <Group>
          {savedBlePeers.length === 0 ? (
            <Row icon="📍" title="No devices connected yet" value="Add a nearby device to get started" last />
          ) : savedBlePeers.map((peer, index) => {
            const signal = signalStrength(peer.rssi);
            return (
              <View key={peer.id} style={[s.row, index === savedBlePeers.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={s.rowIconWrap}><LineGlyph name="📍" size={18} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>{peer.name}</Text>
                  <Text style={s.muted}>{peer.connected ? 'Connected by Bluetooth' : 'Not connected'}</Text>
                </View>
                <Text style={{ color: peer.connected ? signal.color : C.muted, fontSize: 12 }}>
                  {peer.connected ? signal.label : 'Offline'}
                </Text>
                <Pressable onPress={() => { void removeBluetoothPeer(peer.id); }} hitSlop={10} style={{ marginLeft: 12 }}>
                  <Text style={{ color: C.red, fontSize: 13 }}>Remove</Text>
                </Pressable>
              </View>
            );
          })}
        </Group>
        <Pressable
          style={s.addBtn}
          disabled={savedBlePeers.length >= MAX_SAVED_BLE_PEERS || bleStatus !== 'ready'}
          onPress={() => {
            setPeerPickerOpen(true);
            void scanForBluetoothPeers();
          }}
        >
          <View style={s.btnContent}>
            <Plus color={C.blue} size={18} />
            <Text style={s.linkActionText}>{savedBlePeers.length >= MAX_SAVED_BLE_PEERS ? 'Maximum devices added' : 'Add nearby device'}</Text>
          </View>
        </Pressable>
        {bleError ? <Text style={[s.muted, { color: C.red, marginTop: 8 }]}>{bleError}</Text> : null}
        <Text style={[s.muted, { marginTop: 10 }]}>
          Only SafePath AI devices with Bluetooth enabled can connect. Messages are sent only to connected devices; avoid sharing sensitive personal information.
        </Text>
        <Btn
          title="Broadcast Message"
          disabled={savedBlePeers.every((peer) => !peer.connected)}
          onPress={() => setBroadcastModalOpen(true)}
        />
      </>
    );
  }

  function renderNearby() {
    const cats = [
      ['🏥', 'Hospitals', 'hospital'],
      ['⛽', 'Fuel', 'fuel'],
      ['🏨', 'Hotels', 'hotel'],
      ['🍴', 'Restaurants', 'restaurant'],
      ['➕', 'Medical', 'medical'],
      ['👮', 'Police', 'police'],
      ['🏧', 'ATM', 'atm'],
    ] as const;
    const restaurants = nearbyCategory === 'restaurant'
      ? nearbyPlaces
        .filter((place) => place.distance_m <= 5000
          && place.diet_type === foodFilter
          && place.name.toLowerCase().includes(search.trim().toLowerCase()))
        .sort((a, b) => a.distance_m - b.distance_m || a.name.localeCompare(b.name))
      : [];
    return (
      <>
        <Field value={search} onChangeText={setSearch} placeholder="Search services" icon="⌕" />
        <View style={s.catGrid}>
          {cats.map(([i, l, category]) => (
            <Pressable key={l} style={[s.cat, nearbyCategory === category && s.tripChoiceActive]} disabled={nearbyLoading} onPress={() => {
              setNearbyLoading(true);
              setNearbyCategory(category);
              setNearbyError('');
              setNearbyPlaces([]);
              Location.requestForegroundPermissionsAsync()
                .then(async (permission) => {
                  if (permission.status !== 'granted') throw new Error('Location permission is required to find nearby services.');
                  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
                  const response = await fetch(`${API_URL}/routes/nearby?lat=${position.coords.latitude}&lng=${position.coords.longitude}&category=${category}`);
                  if (!response.ok) throw new Error('Nearby services could not be loaded.');
                  const results: unknown = await response.json();
                  if (!Array.isArray(results)) throw new Error('Nearby services returned an invalid response.');
                  const places = results.filter((item): item is NearbyPlace => (
                    !!item && typeof item === 'object'
                    && typeof (item as NearbyPlace).name === 'string'
                    && typeof (item as NearbyPlace).lat === 'number'
                    && typeof (item as NearbyPlace).lng === 'number'
                    && typeof (item as NearbyPlace).distance_m === 'number'
                    && (item as NearbyPlace).distance_m >= 0
                    && (item as NearbyPlace).distance_m <= 5000
                  )).sort((a, b) => a.distance_m - b.distance_m || a.name.localeCompare(b.name));
                  setNearbyPlaces(places);
                  if (category !== 'restaurant') go('navigate');
                })
                .catch((error) => {
                  const message = error instanceof Error ? error.message : 'Nearby services could not be loaded.';
                  setNearbyError(message);
                  Alert.alert('Nearby services unavailable', message);
                })
                .finally(() => setNearbyLoading(false));
            }}>
              <Text style={{ fontSize: 24 }}>{i}</Text>
              <Text style={s.mini}>{nearbyLoading && nearbyCategory === category ? 'Loading…' : l}</Text>
            </Pressable>
          ))}
        </View>
        {nearbyError ? <Text style={[s.tripError, { marginTop: 12 }]}>{nearbyError}</Text> : null}
        {nearbyCategory && nearbyPlaces.length === 0 && !nearbyLoading
          ? <Text style={[s.muted, { marginTop: 14 }]}>No {nearbyCategory} services found within 5 km.</Text>
          : null}
        <Section>Restaurants</Section>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Btn
              title="Veg only"
              icon="🌿"
              small
              outline={foodFilter !== 'Veg'}
              onPress={() => setFoodFilter('Veg')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Btn
              title="Non-veg only"
              icon="🔺"
              small
              outline={foodFilter !== 'Non-Veg'}
              danger={foodFilter === 'Non-Veg'}
              onPress={() => setFoodFilter('Non-Veg')}
            />
          </View>
        </View>
        {nearbyCategory !== 'restaurant' ? (
          <Text style={[s.muted, { marginTop: 4 }]}>Select Restaurants above to find nearby places.</Text>
        ) : nearbyLoading ? (
          <ActivityIndicator color={C.blueLight} style={{ marginTop: 12 }} />
        ) : restaurants.length === 0 ? (
          <Text style={[s.muted, { marginTop: 4 }]}>
            {nearbyPlaces.length
              ? `No ${foodFilter === 'Veg' ? 'vegetarian' : 'non-vegetarian'} restaurants with a verified dietary tag match your search within 5 km.`
              : 'No nearby restaurants found within 5 km.'}
          </Text>
        ) : restaurants.map((place) => (
          <View key={`${place.name}-${place.lat}-${place.lng}`} style={s.place}>
            <Utensils color={C.muted} size={22} strokeWidth={1.8} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.rowTitle}>{place.name}</Text>
              <Text style={[s.muted, { color: foodFilter === 'Veg' ? C.green : C.red }]}>
                {foodFilter} / {(place.distance_m / 1000).toFixed(1)} km
              </Text>
            </View>
          </View>
        ))}
      </>
    );
  }

  function renderOffline() {
    return (
      <>
        <Section>Downloaded Maps</Section>
        <Group>
          <Row icon="🗺️" title="Bengaluru City" value="450 MB" onPress={() => Alert.alert('Bengaluru City', 'Map opened offline.')} />
          <Row icon="🗺️" title="Mysuru District" value="220 MB" onPress={() => Alert.alert('Mysuru District', 'Map opened offline.')} />
          <View style={[s.row, { flexDirection: 'column', alignItems: 'stretch', borderBottomWidth: 0 }]}>
            <View style={s.rowBetween}>
              <Text style={s.rowTitle}>Karnataka State</Text>
              <Text style={s.muted}>0.1 GB · Downloading, {dl}%</Text>
            </View>
            <View style={s.progressTrack}><View style={[s.progressFill, { width: `${dl}%` }]} /></View>
          </View>
        </Group>
        <Section>Download New Map</Section>
        <Field value={search} onChangeText={setSearch} placeholder="Search in the field to maps" icon="⌕" />
        <Group>
          {['Hassan District|310 MB', 'Chikmagalur District|260 MB', 'Coorg District|180 MB']
            .filter((x) => x.toLowerCase().includes(search.toLowerCase()))
            .map((x, i, arr) => {
              const [n, sz] = x.split('|');
              return <Row key={n} icon="🗺️" title={n} value={sz} onPress={() => setDl(Math.min(100, dl + 10))} last={i === arr.length - 1} />;
            })}
        </Group>
      </>
    );
  }

  function renderSavedRoutes() {
    return (
      <>
        <Section>Saved Routes</Section>
        {savedRoutesLoading ? <ActivityIndicator color={C.blueLight} /> : null}
        {!savedRoutesLoading && savedRoutes.length === 0 ? (
          <Text style={s.muted}>No saved routes yet. Generate and save a trip to see it here.</Text>
        ) : null}
        {savedRoutes.map((savedRoute) => (
          <View key={savedRoute.id} style={s.routeOption}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.sm }}>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => askHowToOpenSavedRoute(savedRoute)}
                disabled={savedRouteOpeningId !== null || savedRouteDeletingId !== null}
                accessibilityRole="button"
                accessibilityLabel={`Open saved route from ${savedRoute.origin_name} to ${savedRoute.destination_name}`}
              >
                <Text style={s.rowTitle}>{savedRoute.origin_name} → {savedRoute.destination_name}</Text>
                <Text style={s.muted}>
                  {savedRoute.distance_km.toFixed(1)} km · {Math.round(savedRoute.duration_minutes)} min
                </Text>
                {savedRouteOpeningId === savedRoute.id ? <ActivityIndicator color={C.blueLight} /> : null}
              </Pressable>
              <Btn
                title={savedRouteDeletingId === savedRoute.id ? 'Deleting…' : 'Delete'}
                danger
                small
                disabled={savedRouteOpeningId !== null || savedRouteDeletingId !== null}
                onPress={() => askDeleteSavedRoute(savedRoute)}
              />
            </View>
          </View>
        ))}
      </>
    );
  }

  function renderRoute() {
    const route = selectedTripRoute;
    const costLabel = vehicle === 'ev' ? 'Estimated Energy / Charging Cost' : 'Estimated Fuel / Cost';
    const estimatedCost = route?.estimated_cost === null || route?.estimated_cost === undefined
      ? 'Unavailable'
      : `₹${route.estimated_cost.toFixed(2)} (estimate)`;
    return (
      <>
        {!route ? <Text style={s.muted}>Generate a trip route to see real journey details here.</Text> : null}
        <View style={s.tabs}>
          {['Overview', 'Steps', 'Traffic', 'Reviews'].map((t) => (
            <Pressable key={t} onPress={() => setRouteTab(t)} style={[s.tabBtn, routeTab === t && { borderBottomColor: C.blueLight }]}>
              <Text style={[s.white12, routeTab === t && { color: C.blueLight }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        {routeTab === 'Overview' ? (
          <Group>
            <Row icon="🌐" title="Total Distance" value={route ? formatTripDistance(route.distance_m) : 'Unavailable'} />
            <Row icon="⏱️" title="Estimated Time" value={route ? formatTripDuration(route.duration_s) : 'Unavailable'} />
            <Row icon="⛽" title={costLabel} value={estimatedCost} />
            <Row
              icon="🛡️"
              title="Hazard Score"
              value={route?.safety_score === null || !route ? 'Unavailable' : `${route.safety_score}/100`}
              last
            />
            {tripPlan ? <Text style={[s.mini, { padding: 12 }]}>{tripPlan.estimation_note}</Text> : null}
          </Group>
        ) : routeTab === 'Steps' ? (
          route ? (
            <Group>
              {route.legs.map((leg, index) => (
                <Row
                  key={`${leg.origin_name}-${leg.destination_name}-${index}`}
                  icon={`${index + 1}.`}
                  title={`${leg.origin_name} → ${leg.destination_name}`}
                  value={`${formatTripDistance(leg.distance_m)} · ${formatTripDuration(leg.duration_s)}`}
                  last={index === route.legs.length - 1}
                />
              ))}
            </Group>
          ) : <Text style={s.muted}>No route leg data available.</Text>
        ) : routeTab === 'Traffic' ? (
          <Group>
            <Row
              icon="🚦"
              title="Live traffic data"
              value={tripPlan?.traffic_data_available ? 'Available' : 'Unavailable'}
              last
            />
            <Text style={[s.mini, { padding: 12 }]}>The selected routing provider supplies route duration estimates, not live traffic conditions.</Text>
          </Group>
        ) : (
          <Text style={s.muted}>No trip reviews are available.</Text>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Btn title="Save Route" outline onPress={saveRoute} disabled={loading || !route} /></View>
          <View style={{ flex: 1 }}><Btn title="Download" onPress={() => go('offline')} disabled={!route} /></View>
        </View>
        {renderSavedRoutes()}
      </>
    );
  }

  function renderProfile() {
    return (
      <>
        <View style={[s.center, { paddingVertical: 18 }]}>
          <Pressable
            style={s.avatar}
            onPress={() => {
              if (profilePhotoUri) setProfilePhotoPreviewOpen(true);
              else openProfilePhotoActions();
            }}
            accessibilityRole="button"
            accessibilityLabel={profilePhotoUri ? 'View profile photo' : 'Add profile photo'}
          >
            {profilePhotoUri ? (
              <Image source={{ uri: profilePhotoUri }} style={s.avatarImage} resizeMode="cover" />
            ) : (
              <Text style={s.avatarText}>{initials}</Text>
            )}
          </Pressable>
          <Text style={[s.h1, { marginTop: 10 }]}>{displayName}</Text>
          <Text style={s.muted}>{user?.email ?? ''}</Text>
        </View>
        <Group>
          {deviceProfileMigration ? (
            <Row
              icon="📥"
              title="Import device data"
              value={`${deviceProfileMigration.categories.length} categories available`}
              onPress={() => {
                setMigrationSelection([]);
                setMigrationModalOpen(true);
              }}
            />
          ) : null}
          <Row
            icon="🚗"
            title="My Vehicle"
            value={vehicleNumberLoading ? 'Loading…' : vehicleNumber || 'Add vehicle number'}
            onPress={openVehicleEditor}
          />
          <Row icon="📞" title="Emergency Contacts" value={`${emergencyContacts.length} Contacts`} onPress={() => go('emergency')} />
          <Row
            icon="📍"
            title="Saved Places"
            value={savedPlacesLoading ? 'Loading…' : `${savedPlaces.length} Places`}
            onPress={() => {
              if (savedPlaces.length === 0) {
                Alert.alert('Saved Places', 'You have no saved places yet.');
                return;
              }
              setSavedPlacesPickerOpen(true);
            }}
          />
          <Row
            icon="🕘"
            title="Route History"
            value={savedRoutesLoading ? 'Loading…' : `${savedRoutes.length} ${savedRoutes.length === 1 ? 'Trip' : 'Trips'}`}
            onPress={() => go('route')}
          />
          <Row icon="⚙️" title="Settings" onPress={() => go('settings')} />
          <Row icon="🚪" title="Logout" onPress={() => { void logout(); }} last />
        </Group>
      </>
    );
  }

  function renderAccident() {
    return (
      <View style={{ alignItems: 'center' }}>
        <Text style={[s.h1, { marginTop: 20 }]}>Accident Detected</Text>
        <Text style={[s.muted, { textAlign: 'center', marginTop: 10, fontSize: 13 }]}>
          Possible accident detected. If you do not cancel, an SOS will be sent when the countdown ends.
        </Text>
        <View style={s.countOuter}>
          <View style={s.countInner}>
            <Text style={s.countText}>{String(countdown).padStart(2, '0')}</Text>
            <Text style={{ color: C.orange }}>Seconds</Text>
          </View>
        </View>
        <View style={{ width: '100%' }}>
          <Btn title="I Need Help" danger pill onPress={() => { triggerSos('accident'); setStack(['home']); }} />
          <Btn title="I'm Fine, Cancel" outline pill onPress={() => setStack(['home'])} />
        </View>
        <Text style={[s.muted, { marginTop: 24, textAlign: 'center' }]}>Your location will be shared with emergency contacts.</Text>
      </View>
    );
  }

  function renderCommunity() {
    const reportIcon: Record<string, string> = {
      pothole: '⚠️', traffic_jam: '🚗', accident: '🚨', flooded_road: '🌊',
      flood: '🌊', fire: '🔥', blockage: '🚧',
    };
    const reportCategory: Record<string, string> = {
      pothole: 'Hazards', traffic_jam: 'Traffic', accident: 'Accidents', flooded_road: 'Hazards',
      flood: 'Hazards', fire: 'Hazards', blockage: 'Hazards',
    };
    const visibleReports = communityReports.filter((report) =>
      reportFilter === 'All' || reportCategory[report.incident_type] === reportFilter
    );
    const relativeTime = (createdAt: string) => {
      const elapsed = Math.max(0, Date.now() - parseBackendUtcTimestamp(createdAt).getTime());
      const minutes = Math.floor(elapsed / 60000);
      if (minutes < 1) return 'Just now';
      if (minutes < 60) return `${minutes} min ago`;
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `${hours} hr ago`;
      return `${Math.floor(hours / 24)} day ago`;
    };

    return (
      <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {['All', 'Hazards', 'Traffic', 'Accidents'].map((f) => <Chip key={f} label={f} active={reportFilter === f} onPress={() => setReportFilter(f)} />)}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Btn
              title={reportSelectionMode ? 'Cancel Selection' : 'Select Reports'}
              outline
              small
              onPress={() => {
                setReportSelectionMode((active) => !active);
                setSelectedReportIds([]);
              }}
            />
          </View>
          {reportSelectionMode ? (
            <View style={{ flex: 1 }}>
              <Btn
                title={`Delete Selected${selectedReportIds.length ? ` (${selectedReportIds.length})` : ''}`}
                danger
                small
                disabled={selectedReportIds.length === 0}
                onPress={() => { void deleteSelectedCommunityReports(); }}
              />
            </View>
          ) : null}
        </View>
        {communityLoading ? <Text style={[s.muted, { textAlign: 'center', marginVertical: 16 }]}>Loading reports…</Text> : null}
        {communityError ? <Text style={[s.muted, { color: C.red, textAlign: 'center', marginVertical: 16 }]}>{communityError}</Text> : null}
        {!communityLoading && !communityError && visibleReports.length === 0 ? <Text style={[s.muted, { textAlign: 'center', marginVertical: 16 }]}>No community reports in this category.</Text> : null}
        {visibleReports.map((report) => (
          <Pressable
            key={report.id}
            style={s.report}
            onPress={() => {
              if (reportSelectionMode) {
                if (user?.id !== report.user_id) return;
                setSelectedReportIds((current) => current.includes(report.id)
                  ? current.filter((id) => id !== report.id)
                  : [...current, report.id]);
                return;
              }
              setSelectedReportDetails(report);
            }}
          >
            {reportSelectionMode ? (
              <Text style={{ color: user?.id === report.user_id ? C.blueLight : C.muted, fontSize: 24, width: 28 }}>
                {selectedReportIds.includes(report.id) ? '☑' : '☐'}
              </Text>
            ) : null}
            {report.media_url ? (
              <Image source={{ uri: report.media_url }} style={{ width: 44, height: 44, borderRadius: 8 }} resizeMode="cover" />
            ) : (
              <LineGlyph name={reportIcon[report.incident_type] ?? '⚠️'} size={24} color={C.muted} />
            )}
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.rowTitle}>{report.incident_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</Text>
              <Text style={s.muted}>{report.lat.toFixed(4)}, {report.lng.toFixed(4)}</Text>
              {report.description ? <Text style={s.muted}>{report.description}</Text> : null}
              <Text style={s.muted}>{relativeTime(report.created_at)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 8 }}>
              <Pressable onPress={async () => {
                try {
                  await api(`/reports/${report.id}/vote`, { method: 'POST', body: { user_id: user?.id ?? null, vote: 'up' } });
                  await loadCommunityReports();
                } catch (error) {
                  Alert.alert('Vote could not be saved', error instanceof Error ? error.message : 'Please try again.');
                }
              }}>
                <View style={s.voteCount}>
                  <ArrowUp color={C.red} size={16} strokeWidth={1.8} />
                  <Text style={s.voteText}>{report.upvotes}</Text>
                </View>
              </Pressable>
            </View>
          </Pressable>
        ))}
        <Pressable style={s.fab} onPress={openReportForm}>
          <View style={s.btnContent}><Plus color={C.white} size={18} /><Text style={s.btnText}>Report</Text></View>
        </Pressable>

        <Modal
          visible={selectedReportDetails !== null}
          transparent
          animationType="slide"
          onRequestClose={() => setSelectedReportDetails(null)}
        >
          <View style={s.vehicleModalBackdrop}>
            <View style={s.vehicleModal}>
              {selectedReportDetails ? (
                <>
                  <Text style={s.h1}>
                    {selectedReportDetails.incident_type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                  </Text>
                  {selectedReportDetails.media_url ? (
                    <Image
                      source={{ uri: selectedReportDetails.media_url }}
                      style={[s.reportPhoto, { marginTop: 14 }]}
                      resizeMode="cover"
                    />
                  ) : <Text style={[s.muted, { marginTop: 14 }]}>No image attached.</Text>}
                  <Text style={[s.white12, { marginTop: 12 }]}>
                    Date and time: {parseBackendUtcTimestamp(selectedReportDetails.created_at).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'short',
                      timeStyle: 'medium',
                    })} IST
                  </Text>
                  <Text style={[s.white12, { marginTop: 8 }]}>
                    Uploaded by: {selectedReportDetails.user_id ?? 'Guest user'}
                  </Text>
                  <Text style={[s.white12, { marginTop: 8 }]}>
                    Location: {selectedReportDetails.lat.toFixed(5)}, {selectedReportDetails.lng.toFixed(5)}
                  </Text>
                  {selectedReportDetails.description ? (
                    <Text style={[s.muted, { marginTop: 8 }]}>{selectedReportDetails.description}</Text>
                  ) : null}
                  <Btn title="Close" outline onPress={() => setSelectedReportDetails(null)} />
                </>
              ) : null}
            </View>
          </View>
        </Modal>

        <Modal
          visible={reportFormOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!reportSubmitting) setReportFormOpen(false);
          }}
        >
          <View style={s.reportModalBackdrop}>
            <ScrollView
              style={s.reportModal}
              contentContainerStyle={s.reportModalContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={s.h1}>Create Community Report</Text>
              <Text style={s.muted}>Incident type</Text>
              <View style={s.reportTypeGrid}>
                {([
                  ['pothole', '⚠️', 'Pothole'],
                  ['traffic_jam', '🚗', 'Traffic jam'],
                  ['accident', '🚨', 'Accident'],
                  ['flooded_road', '🌊', 'Flooded road'],
                ] as [ReportType, string, string][]).map(([type, icon, label]) => (
                  <Pressable key={type} onPress={() => setReportType(type)} style={[s.reportTypeChip, reportType === type && { backgroundColor: C.blue, borderColor: C.blue }]}>
                    <LineGlyph name={icon} size={16} color={reportType === type ? C.bg : C.muted} />
                    <Text style={[s.white12, reportType === type && { color: C.bg }]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              {reportPhotoUri ? (
                <>
                  {/* eslint-disable-next-line @typescript-eslint/no-var-requires */}
                  <Image source={{ uri: reportPhotoUri }} style={s.reportPhoto} resizeMode="cover" />
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}><Btn title="Retake" outline onPress={() => captureReportPhoto('camera')} /></View>
                    <View style={{ flex: 1 }}><Btn title="Replace" outline onPress={() => captureReportPhoto('gallery')} /></View>
                  </View>
                </>
              ) : (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}><Btn title="Camera" outline onPress={() => captureReportPhoto('camera')} /></View>
                  <View style={{ flex: 1 }}><Btn title="Gallery" outline onPress={() => captureReportPhoto('gallery')} /></View>
                </View>
              )}
              <Text style={[s.muted, { marginTop: 12 }]}>Location: {reportLocation ? `${reportLocation.lat.toFixed(5)}, ${reportLocation.lng.toFixed(5)}` : 'Fetching GPS…'}</Text>
              <TextInput value={reportDescription} onChangeText={setReportDescription} placeholder="Optional description" placeholderTextColor={C.muted} multiline style={s.reportDescription} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Btn title="Cancel" outline disabled={reportSubmitting} onPress={() => setReportFormOpen(false)} /></View>
                <View style={{ flex: 1 }}><Btn title={reportSubmitting ? 'Submitting…' : 'Submit Report'} disabled={reportSubmitting} onPress={() => {
                  Alert.alert(
                    'Submit report?',
                    'Confirm that the hazard details and location are accurate before submitting.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Submit', onPress: submitCommunityReport },
                    ]
                  );
                }} /></View>
              </View>
            </ScrollView>
          </View>
        </Modal>
      </>
    );
  }

  function renderSettings() {
    return (
      <>
        <View style={[s.group, { padding: 14 }]}>
          <Text style={s.rowTitle}>Dark Mode</Text>
          <View style={s.segment}>
            {(['Off', 'On', 'System'] as const).map((o) => (
              <Pressable
                key={o}
                onPress={() => selectDarkMode(o)}
                style={[s.seg, darkMode === o && { backgroundColor: C.blue }]}
                accessibilityRole="button"
                accessibilityState={{ selected: darkMode === o }}
              >
                <Text style={s.white12}>{o}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={[s.group, s.rowBetween, { padding: 14 }]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={s.rowTitle}>Automatic accident detection</Text>
            <Text style={s.muted}>Use motion and GPS during active navigation to start the SOS countdown.</Text>
          </View>
          <Switch
            value={autoAccidentDetectionEnabled}
            onValueChange={requestAutoAccidentDetectionChange}
            disabled={!autoAccidentDetectionPreferenceLoaded || autoAccidentDetectionSaving}
            accessibilityLabel="Automatic accident detection"
            trackColor={{ true: C.green, false: C.border }}
            thumbColor={C.white}
          />
        </View>
        <Group>
          <Row icon="📶" title="Communication" value="Mesh, Wi-Fi Direct" onPress={() => go('comm')} />
          <Row icon="🗺️" title="Offline Maps" value="Manage maps" onPress={() => go('offline')} />
          <Row icon="🧭" title="Navigation" value="Route preferences" onPress={() => go('trip')} />
          <Row icon="🆘" title="Emergency SOS" value="Contacts" onPress={() => go('emergency')} />
          <Row icon="🔔" title="Notifications" value="Alerts & Updates" onPress={() => Alert.alert('Notifications', 'Notification preferences.')} />
          <Row icon="🔐" title="Privacy & Security" onPress={() => Alert.alert('Privacy & Security', 'Privacy settings.')} last />
        </Group>
        <Group>
          <Row icon="ℹ️" title="About SafePath AI" value="Version 2.0.0" onPress={() => Alert.alert('SafePath AI', 'Version 2.0.0')} />
          <Row icon="🚪" title="Logout" onPress={() => { void logout(); }} last />
        </Group>
      </>
    );
  }

  function renderEmergency() {
    return (
      <>
        <Text style={[s.white12, { textAlign: 'center', fontSize: 14, marginTop: 4 }]}>Fill only if you want to share{'\n'}during emergency</Text>
        <Section>Emergency Contacts</Section>
        {contactsLoading ? <Text style={s.muted}>Loading saved contacts…</Text> : null}
        {!contactsLoading && emergencyContacts.length === 0 && !pendingEmergencyContactUndo ? (
          <Text style={s.muted}>No emergency contacts added yet.</Text>
        ) : null}
        {emergencyContacts.map((contact, index) => (
          <React.Fragment key={contact.id}>
            {pendingEmergencyContactUndo?.index === index
              ? <TripStopUndoStrip message="Contact removed" onUndo={undoEmergencyContactRemoval} />
              : null}
            <SwipeableTripStop
              index={index}
              enabled={false}
              onMove={() => {}}
              onDelete={(contactIndex) => { void removeEmergencyContactWithUndo(contactIndex); }}
              restored={restoredEmergencyContactId === contact.id}
              rowType="contact"
            >
              <View style={s.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>{contact.name}</Text>
                  <Text style={s.muted}>{contact.phone}</Text>
                </View>
              </View>
            </SwipeableTripStop>
          </React.Fragment>
        ))}
        {pendingEmergencyContactUndo && pendingEmergencyContactUndo.index >= emergencyContacts.length
          ? <TripStopUndoStrip message="Contact removed" onUndo={undoEmergencyContactRemoval} />
          : null}
        <Pressable style={s.addBtn} onPress={openContactEditor}>
          <View style={s.btnContent}><Plus color={C.blue} size={18} /><Text style={s.linkActionText}>Add contact</Text></View>
        </Pressable>
        <Field label="Name" value={name} onChangeText={setName} />
        <CountryPhoneField label="Phone" countryCode={countryCode} onCountryCodeChange={setCountryCode} value={phone} onChangeText={setPhone} />
        <View style={{ marginTop: 12 }}>
          <Text style={s.label}>Blood Group <Text style={s.muted}>(Optional)</Text></Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[s.inputWrap, { flex: 1 }]}>
              <TextInput value={bloodGroup} onChangeText={setBloodGroup} style={s.input} placeholder="e.g. O+" placeholderTextColor={C.muted} autoCapitalize="characters" />
            </View>
            <Pressable style={s.skip} onPress={() => setBloodGroup('')}><Text style={s.white12}>Skip</Text></Pressable>
          </View>
        </View>
        <View style={{ marginTop: 12 }}>
          <Text style={s.label}>Medical Notes <Text style={s.muted}>(Optional)</Text></Text>
          <View style={[s.inputWrap, { minHeight: 80, alignItems: 'flex-start' }]}>
            <TextInput value={notes} onChangeText={setNotes} multiline style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} placeholderTextColor={C.muted} />
          </View>
        </View>
        <View style={[s.group, s.rowBetween, { padding: 14, marginTop: 12 }]}>
          <Text style={[s.rowTitle, { flex: 1 }]}>Share this info with{'\n'}emergency contacts</Text>
          <Switch value={shareInfo} onValueChange={setShareInfo} trackColor={{ true: C.yellow, false: C.border }} thumbColor={C.white} />
        </View>
        <Btn title="Save" onPress={() => { void saveEmergencyDetails(); }} />
      </>
    );
  }

  function content() {
    switch (screen) {
      case 'splash': return renderSplash();
      case 'login': return renderLogin();
      case 'reset-password': return renderResetPassword();
      case 'home': return renderHome();
      case 'navigate': return renderNavigate(1);
      case 'navigate2': return renderNavigate(2);
      case 'trip': return renderTrip();
      case 'sos': return renderSos();
      case 'comm': return renderComm();
      case 'nearby': return renderNearby();
      case 'offline': return renderOffline();
      case 'route': return renderRoute();
      case 'profile': return renderProfile();
      case 'accident': return renderAccident();
      case 'community': return renderCommunity();
      case 'settings': return renderSettings();
      case 'emergency': return renderEmergency();
    }
  }

  const showHeader = !['splash', 'login', 'reset-password', 'home', 'accident', 'navigate', 'navigate2'].includes(screen);
  const showTabs = TAB_SCREENS.includes(screen) && screen !== 'navigate' && screen !== 'navigate2';
  const activeTab: Screen =
    screen === 'navigate2' ? 'navigate' : screen === 'route' ? 'trip' : TABS.some((t) => t.key === screen) ? screen : 'home';
  const isDanger = screen === 'accident' || screen === 'sos';

  useEffect(() => {
    if (!showTabs) {
      navAnimations.forEach((progress, index) => {
        progress.stopAnimation();
        progress.setValue(TABS[index].key === activeTab ? 1 : 0);
      });
      return;
    }

    const animations = navAnimations.map((progress, index) =>
      Animated.timing(progress, {
        toValue: TABS[index].key === activeTab ? 1 : 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    );
    const transition = Animated.parallel(animations);
    transition.start();

    return () => transition.stop();
  }, [activeTab, navAnimations, showTabs]);

  return (
    <View style={[s.outer, isDanger && { backgroundColor: C.redDark }]}>
    <SafeAreaView
      style={[s.safe, s.phone, isDanger && { backgroundColor: C.redDark }]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        const bounds = { width, height };
        sosBoundsRef.current = bounds;
        if (!sosPositionRef.current) {
          const initial = { x: width - 76, y: height - 142 };
          sosPositionRef.current = initial;
          sosAnimatedPosition.setValue(initial);
          setSosPositionReady(true);
        }
      }}
    >
      <StatusBar
        barStyle={isDarkMode ? 'light-content' : 'dark-content'}
      />
      <Modal
        visible={migrationModalOpen && Boolean(deviceProfileMigration)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!migrationBusy) setMigrationModalOpen(false);
        }}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.h1}>Import device data?</Text>
            <Text style={[s.muted, { marginTop: 8 }]}>
              This data is stored on this device. Choose only items that belong to you. Selected items will be uploaded to {user?.email ?? 'your account'} after you confirm; unselected items stay on this device.
            </Text>
            {deviceProfileMigration?.categories.map((category) => {
              const selected = migrationSelection.includes(category);
              const descriptions: Record<ProfileMigrationCategory, string> = {
                profile_photo: profilePhotoUri ? 'Profile photo (replaces current photo)' : 'Profile photo',
                emergency_contacts: `Emergency contacts (${deviceProfileMigration.emergencyContacts?.length ?? 0})`,
                vehicle_details: vehicleNumber ? 'Vehicle details (replaces current)' : 'Vehicle details',
                saved_places: `Saved places (${deviceProfileMigration.savedPlaces?.length ?? 0})`,
              };
              return (
                <Pressable
                  key={category}
                  style={[s.migrationOption, selected && s.tripChoiceActive]}
                  onPress={() => setMigrationSelection((current) => selected
                    ? current.filter((item) => item !== category)
                    : [...current, category]
                  )}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  disabled={migrationBusy}
                >
                  <View style={[s.migrationCheckbox, selected && s.migrationCheckboxSelected]}>
                    {selected ? <Text style={s.migrationCheckboxText}>✓</Text> : null}
                  </View>
                  <Text style={s.rowTitle}>{descriptions[category]}</Text>
                </Pressable>
              );
            })}
            <Text style={[s.mini, { marginTop: 10 }]}>Contacts and places are merged without duplicates. Selected vehicle details or profile photo replace the current account value.</Text>
            <Text style={[s.mini, { marginTop: 10 }]}>Nothing uploads until you choose items and confirm below.</Text>
            <Btn
              title={migrationBusy ? 'Uploading…' : 'Upload selected data'}
              disabled={migrationBusy || migrationSelection.length === 0}
              onPress={() => { void importSelectedDeviceData(); }}
            />
            <Btn
              title="Not now"
              outline
              disabled={migrationBusy}
              onPress={() => setMigrationModalOpen(false)}
            />
          </View>
        </View>
      </Modal>
      <Modal
        visible={profilePhotoPreviewOpen && Boolean(profilePhotoUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setProfilePhotoPreviewOpen(false)}
      >
        <View style={s.profilePhotoPreviewBackdrop}>
          <Pressable
            style={s.profilePhotoPreviewClose}
            onPress={() => setProfilePhotoPreviewOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close profile photo"
          >
            <X color={C.white} size={24} />
          </Pressable>
          <Pressable
            style={s.profilePhotoPreviewEdit}
            onPress={() => {
              setProfilePhotoPreviewOpen(false);
              openProfilePhotoActions();
            }}
            accessibilityRole="button"
            accessibilityLabel="Edit profile photo"
          >
            <Text style={s.profilePhotoPreviewEditText}>Edit</Text>
          </Pressable>
          {profilePhotoUri ? (
            <Image source={{ uri: profilePhotoUri }} style={s.profilePhotoPreviewImage} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>
      <Modal
        visible={profilePhotoActionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProfilePhotoActionsOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.h1}>Edit profile photo</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>Choose how to update your photo.</Text>
            <Btn
              title="Take photo"
              onPress={() => {
                setProfilePhotoActionsOpen(false);
                void chooseProfilePhoto('camera');
              }}
            />
            <Btn
              title="Choose from gallery"
              outline
              onPress={() => {
                setProfilePhotoActionsOpen(false);
                void chooseProfilePhoto('gallery');
              }}
            />
            {profilePhotoUri ? (
              <Btn
                title="Remove photo"
                outline
                onPress={() => {
                  setProfilePhotoActionsOpen(false);
                  removeProfilePhoto();
                }}
              />
            ) : null}
            <Btn title="Cancel" outline onPress={() => setProfilePhotoActionsOpen(false)} />
          </View>
        </View>
      </Modal>
      <Modal
        visible={savedPlacesPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSavedPlacesPickerOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.h1}>Saved Places</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>Select a place to show it on the map.</Text>
            {savedPlaces.map((place) => (
              <Pressable
                key={`${place.name}-${place.lat}-${place.lng}`}
                style={s.savedPlaceOption}
                onPress={() => openSavedPlace(place)}
              >
                <LineGlyph name="📍" size={20} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>{place.name}</Text>
                  <Text style={s.mini}>{place.lat.toFixed(5)}, {place.lng.toFixed(5)}</Text>
                </View>
                <ChevronRight color={C.muted} size={18} strokeWidth={1.8} />
              </Pressable>
            ))}
            <Btn title="Cancel" outline onPress={() => setSavedPlacesPickerOpen(false)} />
          </View>
        </View>
      </Modal>
      <Modal
        visible={navigationVehiclePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNavigationVehiclePickerOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.h1}>Vehicle type</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>Select the vehicle for live navigation.</Text>
            {([
              ['bike', '🏍️', 'Bike'],
              ['car', '🚗', 'Car'],
              ['ev', '🔌', 'EV'],
              ['bus', '🚌', 'Bus'],
            ] as [TripVehicle, string, string][]).map(([value, icon, label]) => (
              <Pressable
                key={value}
                style={[s.navigationVehicleOption, navigationVehicle === value && s.navigationVehicleOptionActive]}
                onPress={() => {
                  setNavigationVehicle(value);
                  setNavigationVehiclePickerOpen(false);
                }}
              >
                <LineGlyph name={icon} size={20} />
                <Text style={s.rowTitle}>{label}</Text>
                {navigationVehicle === value ? <Check color={C.green} size={18} strokeWidth={2} /> : null}
              </Pressable>
            ))}
            <Btn title="Cancel" outline onPress={() => setNavigationVehiclePickerOpen(false)} />
          </View>
        </View>
      </Modal>
      <Modal
        visible={vehicleEditorOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setVehicleEditorOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.rowTitle}>My Vehicle</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>Enter a valid Indian registration number (for example, KA03AB1234).</Text>
            <View style={[s.inputWrap, { marginTop: 14 }]}>
              <TextInput
                value={vehicleNumberDraft}
                onChangeText={(value) => setVehicleNumberDraft(value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                placeholder="KA03AB1234"
                placeholderTextColor={C.muted}
                maxLength={11}
                autoCapitalize="characters"
                autoCorrect={false}
                style={s.input}
                returnKeyType="done"
                onSubmitEditing={saveVehicleNumber}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Btn title="Cancel" outline onPress={() => setVehicleEditorOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn title="Save" onPress={saveVehicleNumber} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={contactEditorOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setContactEditorOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.rowTitle}>Add Emergency Contact</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>Add someone to contact in an emergency.</Text>
            <View style={{ marginTop: 14 }}>
              <Text style={s.label}>Name</Text>
              <View style={s.inputWrap}>
                <TextInput
                  value={contactNameDraft}
                  onChangeText={(value) => setContactNameDraft(sanitizeContactName(value))}
                  placeholder="Contact name"
                  placeholderTextColor={C.muted}
                  maxLength={120}
                  autoCapitalize="words"
                  style={s.input}
                  returnKeyType="next"
                />
              </View>
            </View>
            <View style={{ marginTop: 12 }}>
              <Text style={s.label}>Phone number</Text>
              <View style={s.inputWrap}>
                <TextInput
                  value={contactPhoneDraft}
                  placeholder="Phone number"
                  placeholderTextColor={C.muted}
                  maxLength={10}
                  keyboardType="phone-pad"
                  onChangeText={(value) => setContactPhoneDraft(value.replace(/\D/g, '').slice(0, 10))}
                  style={s.input}
                  returnKeyType="done"
                  onSubmitEditing={saveEmergencyContact}
                />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Btn title="Cancel" outline onPress={() => setContactEditorOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn title="Save Contact" onPress={saveEmergencyContact} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={peerPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPeerPickerOpen(false);
          void nearbyBluetooth.stopScan();
          setBleScanning(false);
        }}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={[s.vehicleModal, { maxHeight: '80%' }]}>
            <Text style={s.rowTitle}>Add Nearby Device</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>
              Select a SafePath AI device that is currently advertising over Bluetooth.
            </Text>
            {Platform.OS !== 'android' ? (
              <Text style={[s.muted, { color: C.orange, marginTop: 12 }]}>
                Bluetooth connections require the Android app build.
              </Text>
            ) : null}
            {bleError ? <Text style={[s.muted, { color: C.red, marginTop: 10 }]}>{bleError}</Text> : null}
            {bleScanning ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 }}>
                <ActivityIndicator color={C.blueLight} />
                <Text style={s.muted}>Searching nearby for 12 seconds…</Text>
              </View>
            ) : nearbyBlePeers.length === 0 ? (
              <Text style={[s.muted, { marginTop: 16 }]}>No compatible devices found. Both phones must have this screen open.</Text>
            ) : null}
            <ScrollView style={{ marginTop: 10, flexGrow: 0 }}>
              {nearbyBlePeers
                .filter((peer) => !savedBlePeers.some((savedPeer) => savedPeer.id === peer.id))
                .map((peer) => (
                  <View key={peer.id} style={s.row}>
                    <View style={s.rowIconWrap}><LineGlyph name="📍" size={18} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowTitle}>{peer.name}</Text>
                      <Text style={s.muted}>Bluetooth signal {peer.rssi} dBm</Text>
                    </View>
                    <Pressable onPress={() => { void connectToBluetoothPeer(peer); }} hitSlop={8}>
                      <Text style={{ color: C.blueLight }}>Connect</Text>
                    </Pressable>
                  </View>
                ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Btn
                  title={bleScanning ? 'Searching…' : 'Scan Again'}
                  outline
                  disabled={bleScanning || Platform.OS !== 'android'}
                  onPress={() => { void scanForBluetoothPeers(); }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Btn
                  title="Done"
                  onPress={() => {
                    setPeerPickerOpen(false);
                    void nearbyBluetooth.stopScan();
                    setBleScanning(false);
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={broadcastModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBroadcastModalOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={s.vehicleModal}>
            <Text style={s.rowTitle}>Broadcast Message</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>
              Send a help message to {savedBlePeers.filter((peer) => peer.connected).length} connected SafePath device(s).
            </Text>
            <View style={[s.inputWrap, { minHeight: 110, alignItems: 'flex-start', marginTop: 14 }]}>
              <TextInput
                value={broadcastDraft}
                onChangeText={setBroadcastDraft}
                placeholder="Type a message asking for help"
                placeholderTextColor={C.muted}
                maxLength={1000}
                multiline
                textAlignVertical="top"
                style={[s.input, { minHeight: 92 }]}
              />
            </View>
            <Text style={[s.muted, { marginTop: 8 }]}>Sent directly over Bluetooth. Avoid including passwords or sensitive personal information.</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Btn title="Cancel" outline onPress={() => setBroadcastModalOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn
                  title={broadcastSending ? 'Sending…' : 'Send Help Message'}
                  disabled={broadcastSending}
                  danger
                  onPress={() => { void sendBroadcastMessage(); }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={disableAccidentDetectionWarningOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDisableAccidentDetectionWarningOpen(false)}
      >
        <View style={s.vehicleModalBackdrop}>
          <View style={[s.vehicleModal, s.accidentDetectionWarning]}>
            <Text style={s.rowTitle}>Turn Off Automatic Accident Detection?</Text>
            <Text style={[s.muted, { marginTop: 8 }]}>
              Automatic accident detection will no longer trigger the SOS countdown during active navigation.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Btn
                  title="Cancel"
                  outline
                  onPress={() => setDisableAccidentDetectionWarningOpen(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Btn
                  title={disableAccidentDetectionSeconds > 0
                    ? `Turn Off (${disableAccidentDetectionSeconds})`
                    : 'Turn Off'}
                  danger
                  disabled={disableAccidentDetectionSeconds > 0 || autoAccidentDetectionSaving}
                  onPress={confirmDisableAutoAccidentDetection}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
      {showHeader ? (
        <View style={s.header}>
          <Pressable
            onPress={back}
            style={s.backButton}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ArrowLeft color={C.white} size={20} strokeWidth={2.2} />
          </Pressable>
          <Text style={s.headerTitle} numberOfLines={1}>{TITLES[screen]}</Text>
          <View style={{ width: 40 }} />
        </View>
      ) : null}
      {screen === 'navigate' || screen === 'navigate2' ? (
        <View
          style={[
            s.navigationScreen,
            Platform.OS === 'android' && { paddingTop: StatusBar.currentHeight ?? 24 },
          ]}
        >
          {content()}
        </View>
      ) : screen === 'login' ? (
        <ImageBackground
          source={require('./assets/city.jpg')}
          resizeMode="cover"
          style={s.authBackground}
          imageStyle={s.authBackgroundImage}
        >
          <View pointerEvents="none" style={s.authBackgroundOverlay} />
          <ScrollView
            contentContainerStyle={[s.content, s.authContent]}
            keyboardShouldPersistTaps="handled"
          >
            {content()}
          </ScrollView>
        </ImageBackground>
      ) : (
        <ScrollView
          contentContainerStyle={[s.content, showTabs && { paddingBottom: 96 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={screen === 'community' ? <RefreshControl refreshing={communityLoading} onRefresh={loadCommunityReports} tintColor={C.blueLight} /> : undefined}
        >
          {content()}
        </ScrollView>
      )}
      {!['splash', 'login', 'reset-password', 'sos', 'accident'].includes(screen) ? (
        <Animated.View
          {...sosResponder.panHandlers}
          style={[
            s.sosFab,
            sosPositionReady
              ? { left: sosAnimatedPosition.x, top: sosAnimatedPosition.y, right: undefined, bottom: undefined }
              : null,
          ]}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Emergency SOS. Tap to open, or press and hold to drag."
        >
          <Text style={s.sosFabText}>SOS</Text>
        </Animated.View>
      ) : null}
      {showTabs ? (
        <View style={s.bottomNav}>
          {TABS.map((t, index) => {
            const active = activeTab === t.key;
            const progress = navAnimations[index];
            return (
              <Animated.View
                key={t.key}
                style={[
                  s.navItem,
                  { flexGrow: progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.9] }) },
                ]}
              >
                <Pressable
                  onPress={() => tab(t.key)}
                  style={[s.navPressable, active && s.navPressableActive]}
                  accessibilityRole="tab"
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: active }}
                >
                  <t.icon color={active ? C.white : C.muted} size={20} strokeWidth={2} />
                  <Animated.Text
                    numberOfLines={1}
                    style={[
                      s.navLabel,
                      active && s.navLabelActive,
                      {
                        width: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 44] }),
                        opacity: progress,
                        transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }],
                      },
                    ]}
                  >
                    {t.label}
                  </Animated.Text>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      ) : null}
    </SafeAreaView>
    </View>
  );
}

/* ───────────────────────── Styles ───────────────────────── */
const createStyles = () => StyleSheet.create({
  outer: { flex: 1, backgroundColor: C.bg, alignItems: 'center' },
  phone: { width: '100%', maxWidth: 430, position: 'relative' },
  safe: { flex: 1, backgroundColor: C.bg },
  content: { padding: SPACE.lg, paddingBottom: SPACE.xxl },
  authBackground: { flex: 1, backgroundColor: C.bg },
  authBackgroundImage: { opacity: 0.8 },
  authBackgroundOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(4,7,20,0.52)' },
  authContent: { flexGrow: 1, justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  countryCodeValue: { flexDirection: 'row', alignItems: 'center', width: '100%', gap: SPACE.sm },
  searchContent: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  statusLabelRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  iconButton: { width: 44, height: 44, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
  greetingBlock: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: SPACE.md },
  homeAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  homeAvatarImage: { width: '100%', height: '100%' },
  homeAvatarText: { color: C.white, fontSize: 15, fontWeight: '600', fontFamily: FONT },
  passwordRule: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: SPACE.xs },
  passwordRuleDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.muted, marginHorizontal: 4.5 },

  shield: { fontSize: 84 },
  brand: { color: C.white, fontSize: TYPE.brand, fontWeight: '700', fontFamily: FONT, marginTop: SPACE.md },
  tagline: { color: C.muted, fontSize: 16, fontFamily: FONT, textAlign: 'center', marginTop: SPACE.sm, lineHeight: 24 },
  h1: { color: C.white, fontSize: TYPE.title, fontWeight: '700', fontFamily: FONT, marginTop: SPACE.sm },
  h2: { color: C.white, fontSize: TYPE.section, fontWeight: '600', fontFamily: FONT, marginBottom: SPACE.sm },
  muted: { color: C.muted, fontSize: TYPE.bodySmall, fontFamily: FONT, marginTop: 2, lineHeight: 19 },
  mini: { color: C.muted, fontSize: TYPE.caption, fontFamily: FONT, marginTop: 2 },
  white12: { color: C.white, fontSize: TYPE.bodySmall, fontFamily: FONT },
  link: { color: C.blue, fontSize: 14, fontFamily: FONT, textAlign: 'right', marginTop: SPACE.sm, marginBottom: SPACE.sm },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACE.lg, paddingTop: 50, paddingBottom: SPACE.md },
  headerTitle: { flex: 1, color: C.white, fontSize: 18, fontWeight: '600', fontFamily: FONT, textAlign: 'center' },
  backButton: { width: 44, height: 44, borderRadius: RADIUS.md, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },

  btn: { backgroundColor: C.blue, borderRadius: RADIUS.sm, minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: SPACE.md },
  btnOutline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.border },
  btnContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE.sm, paddingHorizontal: SPACE.md },
  btnText: { color: C.white, fontWeight: '600', fontSize: TYPE.body, fontFamily: FONT },
  linkActionText: { color: C.blue, fontWeight: '500', fontSize: TYPE.bodySmall, fontFamily: FONT },

  label: { color: C.muted, fontSize: TYPE.bodySmall, fontFamily: FONT, marginBottom: SPACE.sm },
  inputWrap: { backgroundColor: C.bg2, borderColor: C.border, borderWidth: 1, borderRadius: RADIUS.sm, paddingHorizontal: SPACE.md, minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, color: C.white, fontSize: TYPE.body, fontFamily: FONT, paddingVertical: 10 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.65)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: C.panel, borderRadius: RADIUS.md, padding: SPACE.lg, borderWidth: 1, borderColor: C.border },

  section: { color: C.white, fontSize: TYPE.section, fontWeight: '600', fontFamily: FONT, marginTop: SPACE.xl, marginBottom: SPACE.md },
  group: { backgroundColor: 'transparent', marginTop: SPACE.sm },
  placeSuggestion: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: RADIUS.sm, padding: SPACE.md, marginTop: SPACE.sm },
  tripSwipeWrap: { position: 'relative' },
  tripSwipeDeleteUnderlay: { position: 'absolute', top: 0, bottom: 10, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, backgroundColor: C.red, borderRadius: 10, paddingRight: 18 },
  contactSwipeDeleteUnderlay: { top: 8, bottom: 0 },
  tripSwipeDeleteHidden: { opacity: 0 },
  tripSwipeDeleteText: { color: C.white, fontSize: 13, fontWeight: '700' },
  tripStop: { gap: 6, marginBottom: 10, backgroundColor: C.bg, borderRadius: 9 },
  tripStopDragging: { backgroundColor: C.panel2, borderRadius: RADIUS.md, elevation: ELEVATION.medium, zIndex: 1 },
  tripReorderHint: { color: C.muted, fontSize: 11, marginTop: -4, marginBottom: 4 },
  tripUndoStrip: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.redDark, borderRadius: RADIUS.sm, paddingHorizontal: SPACE.md, marginTop: SPACE.md, marginBottom: SPACE.sm },
  tripUndoText: { color: C.white, fontSize: 13 },
  tripUndoAction: { color: C.yellow, fontSize: 14, fontWeight: '600', paddingVertical: SPACE.sm, paddingHorizontal: 6 },
  tripPlaceFieldRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tripPlaceFieldMain: { flex: 1, minWidth: 0 },
  holdConfirm: { width: 68, height: 48, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  holdConfirmSegment: { position: 'absolute', width: 5, height: 4, borderRadius: 2, backgroundColor: C.blue },
  holdConfirmTrack: { position: 'absolute', left: 0, top: -10, width: 68, height: 68, borderRadius: 34, borderWidth: 4, borderColor: C.border, backgroundColor: C.bg2 },
  holdConfirmButton: { position: 'absolute', left: 10, top: 0, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel2 },
  holdConfirmButtonComplete: { backgroundColor: C.green },
  holdConfirmCaption: { position: 'absolute', top: 58, left: 0, right: 0, color: C.muted, fontSize: 11, lineHeight: 15, textAlign: 'center' },
  disabledText: { opacity: 0.3 },
  vehicleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tripChoice: { width: '48%', minHeight: 72, alignItems: 'center', justifyContent: 'center', gap: SPACE.sm, backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md },
  tripChoiceActive: { borderColor: C.blue, backgroundColor: C.panel2 },
  preferenceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preferenceChoice: { width: '48%', minHeight: 86, backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md },
  tripError: { color: C.red, fontSize: 13, marginTop: SPACE.md },
  tripMap: { height: 320, borderRadius: RADIUS.md, overflow: 'hidden', marginTop: SPACE.sm },
  routeOption: { backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md, marginTop: SPACE.sm },
  row: { minHeight: 50, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border },
  rowIconWrap: { width: 30, alignItems: 'flex-start', justifyContent: 'center' },
  rowTitle: { color: C.white, fontSize: 15, fontWeight: '500', fontFamily: FONT },
  rowValue: { color: C.muted, fontSize: 13, fontFamily: FONT, marginLeft: 'auto', marginRight: 6 },

  chip: { backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, minHeight: 44, paddingVertical: SPACE.sm, paddingHorizontal: SPACE.md },
  chipActive: { backgroundColor: C.blue, borderColor: C.blue },
  chipContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  greeting: { color: C.white, fontSize: 20, fontWeight: '600', fontFamily: FONT },
  search: { backgroundColor: C.bg2, borderRadius: RADIUS.sm, minHeight: 48, paddingHorizontal: SPACE.md, marginTop: SPACE.lg, borderWidth: 1, borderColor: C.border, justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel2, borderRadius: RADIUS.md, borderLeftWidth: 3, borderLeftColor: C.blue, padding: SPACE.lg, marginTop: SPACE.md },
  heroTitle: { color: C.white, fontSize: 17, fontWeight: '600', fontFamily: FONT },
  heroSub: { color: C.muted, fontSize: 13, fontFamily: FONT, marginTop: 4 },
  heroBtn: { backgroundColor: C.blue, alignSelf: 'flex-start', borderRadius: RADIUS.sm, minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACE.lg, paddingVertical: SPACE.sm, marginTop: SPACE.md },
  heroBtnText: { color: C.bg, fontWeight: '600', fontSize: 14, fontFamily: FONT },
  tileRow: { flexDirection: 'row', gap: SPACE.sm, marginTop: SPACE.lg },
  tile: { flex: 1, backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, minHeight: 82, paddingVertical: SPACE.md, paddingHorizontal: SPACE.xs, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { color: C.white, fontSize: 12, fontFamily: FONT, marginTop: 6, textAlign: 'center' },
  comms: { backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md, marginTop: SPACE.md, flexDirection: 'row', alignItems: 'center' },

  map: { height: 300, backgroundColor: C.bg2, borderRadius: RADIUS.md, marginTop: SPACE.md, overflow: 'hidden', position: 'relative' },
  road: { position: 'absolute', backgroundColor: C.panel2 },
  route: { position: 'absolute', height: 6, backgroundColor: C.blue, borderRadius: 3 },
  pin: { position: 'absolute' },
  userDot: { position: 'absolute', bottom: 40, left: '44%', width: 46, height: 46, borderRadius: 23, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.white },

  navigationScreen: { flex: 1, paddingTop: 12 },
  navigationMapContainer: { flex: 1, position: 'relative' },
  navigationSheet: { position: 'absolute', left: SPACE.md, right: SPACE.md, bottom: SPACE.lg, backgroundColor: 'rgba(10,14,18,0.96)', borderRadius: 38, borderWidth: 2, borderColor: '#3A4148', overflow: 'hidden', zIndex: 20, elevation: ELEVATION.low },
  navigationSheetDragArea: { height: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  navigationSheetPeekDragArea: { height: 8 },
  navigationSheetGrabber: { position: 'absolute', top: 9, alignSelf: 'center', width: 42, height: 4, borderRadius: 2, backgroundColor: '#A8ADB4' },
  navigationPeekContent: { flex: 1, paddingHorizontal: 12, paddingBottom: 6 },
  navigationPeekInfoRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  navigationPeekHome: { width: 54, height: 54, flexShrink: 0, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1.5, borderColor: '#454C53', alignItems: 'center', justifyContent: 'center' },
  navigationPeekSummary: { flex: 1, alignItems: 'flex-start', justifyContent: 'center', minWidth: 0, gap: 3 },
  navigationPeekDivider: { width: 1, height: 46, backgroundColor: '#60666C', flexShrink: 0 },
  navigationPeekDuration: { color: C.green, fontSize: 14, fontWeight: '700' },
  navigationPeekArrivalRow: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  navigationPeekArrival: { color: C.white, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  navigationPeekSubtitle: { color: '#B4B8BD', fontSize: 11, marginTop: 1 },
  navigationPeekExit: { minWidth: 76, minHeight: 46, flexShrink: 0, borderRadius: 25, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  navigationPeekExitContent: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  navigationPeekExitText: { color: C.bg, fontSize: 13, fontWeight: '700', fontFamily: FONT },
  navigationPeekActions: { flexDirection: 'row', alignItems: 'stretch', gap: 8, borderTopWidth: 1, borderTopColor: '#444B51', paddingTop: 7, marginTop: 2 },
  navigationPeekAction: { flex: 1, minWidth: 0, minHeight: 66, alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.025)', borderRadius: 17, borderWidth: 1.5, borderColor: '#41484F', paddingHorizontal: 3 },
  navigationPeekVehicleIcon: { color: C.blue, fontSize: 22 },
  navigationPeekActionLabel: { color: '#B4B8BD', fontSize: 11, fontWeight: '500', fontFamily: FONT, textAlign: 'center' },

  addBtn: { alignItems: 'center', backgroundColor: C.panel, borderRadius: 9, borderWidth: 1, borderColor: C.border, padding: 13, marginTop: 10 },
  vehicleRow: { flexDirection: 'row', gap: 8 },
  vehicle: { flex: 1, alignItems: 'center', backgroundColor: C.panel, borderRadius: 10, borderWidth: 1, borderColor: C.border, paddingVertical: 10 },

  sosOuter: { alignSelf: 'center', width: 230, height: 230, borderRadius: 115, backgroundColor: C.redDark, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  sosInner: { width: 180, height: 180, borderRadius: 90, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', borderWidth: 8, borderColor: C.redDark },
  sosText: { color: C.white, fontWeight: '800', fontSize: 40 },
  sosSlideSection: { marginTop: 16 },
  sosSlideTrack: { height: 58, width: '100%', marginTop: 10, borderRadius: 29, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel2, overflow: 'hidden', justifyContent: 'center' },
  sosSlideFill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 28, backgroundColor: C.redDark },
  sosSlideLabel: { color: C.white, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  sosSlideThumb: { position: 'absolute', left: 0, top: 0, width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: C.white, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' },
  sosSlideThumbConfirmed: { backgroundColor: C.green, borderColor: C.white },

  catGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: SPACE.md, rowGap: SPACE.md },
  cat: { width: '25%', minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: SPACE.xs },
  place: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md, marginTop: SPACE.md },
  rating: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs },
  ratingText: { color: C.yellow, fontSize: TYPE.bodySmall, fontFamily: FONT },
  voteCount: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs },
  voteText: { color: C.red, fontSize: TYPE.bodySmall, fontFamily: FONT },

  progressTrack: { height: 6, backgroundColor: C.border, borderRadius: 3, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: C.blue, borderRadius: 3 },

  tabs: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: C.border },
  tabBtn: { paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 2, borderBottomColor: 'transparent' },

  avatar: { width: 128, height: 128, borderRadius: 64, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: C.white, fontSize: 36, fontWeight: '700' },
  profilePhotoAction: { color: C.blue, fontSize: 14, fontWeight: '500', fontFamily: FONT, marginTop: 8 },
  profilePhotoPreviewBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  profilePhotoPreviewImage: { width: '100%', height: '80%' },
  profilePhotoPreviewClose: { position: 'absolute', top: 48, left: 20, zIndex: 1, width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  profilePhotoPreviewEdit: { position: 'absolute', top: 48, right: 20, zIndex: 1, minWidth: 64, height: 44, borderRadius: 22, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACE.md },
  profilePhotoPreviewEditText: { color: C.white, fontSize: TYPE.bodySmall, fontWeight: '600', fontFamily: FONT },

  countOuter: { width: 230, height: 230, borderRadius: 115, backgroundColor: C.redDark, alignItems: 'center', justifyContent: 'center', marginVertical: 30 },
  countInner: { width: 170, height: 170, borderRadius: 85, borderWidth: 1, borderColor: C.red, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  countText: { color: C.red, fontSize: 60, fontWeight: '500' },

  report: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md, marginTop: SPACE.md },
  vehicleModalBackdrop: { flex: 1, backgroundColor: 'rgba(4,7,20,0.82)', justifyContent: 'center', padding: 20 },
  vehicleModal: { backgroundColor: C.bg2, borderRadius: RADIUS.md, borderWidth: 1, borderColor: C.border, padding: SPACE.lg },
  accidentDetectionWarning: { width: '100%', maxWidth: 360, alignSelf: 'center' },
  migrationOption: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 48, paddingHorizontal: SPACE.md, marginTop: SPACE.sm, borderWidth: 1, borderColor: C.border, borderRadius: RADIUS.sm, backgroundColor: C.panel },
  migrationCheckbox: { width: 22, height: 22, borderWidth: 1, borderColor: C.muted, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  migrationCheckboxSelected: { backgroundColor: C.blue, borderColor: C.blue },
  migrationCheckboxText: { color: C.white, fontSize: 16, fontWeight: '700' },
  navigationVehicleOption: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, minHeight: 48, padding: SPACE.md, marginTop: SPACE.md },
  navigationVehicleOptionActive: { borderColor: C.blueLight, backgroundColor: C.panel2 },
  navigationVehicleIcon: { width: 34, alignItems: 'center' },
  savedPlaceOption: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, minHeight: 48, padding: SPACE.md, marginTop: SPACE.md },
  contactCard: { backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.md, marginTop: SPACE.sm },
  reportModalBackdrop: { flex: 1, backgroundColor: 'rgba(4,7,20,0.82)', justifyContent: 'center', padding: 18 },
  reportModal: { flexGrow: 0, maxHeight: '90%', backgroundColor: C.bg2, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  reportModalContent: { padding: 16 },
  reportTypeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 12 },
  reportTypeChip: { width: '48%', minHeight: 44, backgroundColor: C.panel, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: C.border, padding: SPACE.sm, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: SPACE.sm },
  reportPhoto: { width: '100%', height: 180, borderRadius: 10, marginBottom: 8, backgroundColor: C.panel },
  reportDescription: { minHeight: 72, marginVertical: 12, borderRadius: 9, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, color: C.white, padding: 12, textAlignVertical: 'top' },
  fab: { alignSelf: 'flex-end', backgroundColor: C.blue, borderRadius: 24, minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACE.lg, paddingVertical: SPACE.sm, marginTop: SPACE.lg },

  segment: { flexDirection: 'row', backgroundColor: C.bg2, borderRadius: 8, marginTop: 10, padding: 3 },
  seg: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 6 },
  skip: { backgroundColor: C.panel, borderRadius: 9, borderWidth: 1, borderColor: C.border, paddingHorizontal: 18, justifyContent: 'center' },

  sosFab: { position: 'absolute', right: 18, bottom: 84, width: 58, height: 58, borderRadius: 29, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.white },
  sosFabText: { color: C.bg, fontSize: 14, fontWeight: '800' },
  bottomNav: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 72, backgroundColor: C.bg2, borderTopWidth: 1, borderTopColor: C.border, flexDirection: 'row', alignItems: 'center', gap: SPACE.xs, paddingHorizontal: SPACE.sm },
  navItem: { flexBasis: 0, minWidth: 0, height: 48 },
  navPressable: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 24, paddingHorizontal: SPACE.xs },
  navPressableActive: { backgroundColor: C.panel2, paddingHorizontal: 10 },
  navLabel: { color: C.white, fontSize: 12, fontWeight: '500', fontFamily: FONT, overflow: 'hidden' },
  navLabelActive: { marginLeft: 6 },
});
let s = createStyles();

function MapMock(props: {
  variant?: 1 | 2;
  hazards?: boolean;
  onAccidentDetected?: () => void;
  accidentDetectionEnabled?: boolean;
  routePanelBottomInset?: number;
  mapControlsBottomInset?: number;
  initialCenter?: { lat: number; lng: number };
  initialOrigin?: TripPlace;
  destination?: { lat: number; lng: number } | null;
  nearbyPlaces?: NearbyPlace[];
  vehicleType?: 'bike' | 'car' | 'ev' | 'bus';
  onDestinationChange?: (point: { lat: number; lng: number }, name?: string) => void;
  onRouteSummary?: (summary: RouteSummary | null) => void;
}) {
  return (
    <LiveMap
      apiUrl={API_URL}
      style={{ flex: 1 }}
      dark={C.bg === '#000000'}
      showRoutePanel
      routePanelBottomInset={props.routePanelBottomInset}
      mapControlsBottomInset={props.mapControlsBottomInset}
      initialCenter={props.initialCenter}
      initialOrigin={props.initialOrigin}
      destination={props.destination}
      nearbyPlaces={props.nearbyPlaces}
      vehicleType={props.vehicleType}
      onAccidentDetected={props.onAccidentDetected}
      accidentDetectionEnabled={props.accidentDetectionEnabled}
      onDestinationChange={props.onDestinationChange}
      onRouteSummary={props.onRouteSummary}
    />
  );
}

function isSavedPlace(value: unknown): value is SavedPlace {
  if (!value || typeof value !== 'object') return false;
  const place = value as Record<string, unknown>;
  return typeof place.name === 'string'
    && Number.isFinite(place.lat)
    && Number.isFinite(place.lng);
}