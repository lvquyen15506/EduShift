import { useState } from 'react';
import { Alert, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

// The map is drawn from OpenStreetMap tile images, not react-native-maps: on Android that library
// runs on Google Maps and crashes the app when no Google Maps API key is configured.
const TILE = 256;
const ZOOM = 16;
const MAP_HEIGHT = 190;

function tilePoint(latitude: number, longitude: number) {
  const n = 2 ** ZOOM;
  const lat = (Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * n * TILE,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n * TILE,
  };
}

function TileMap({
  latitude,
  longitude,
  onReady,
}: {
  latitude: number;
  longitude: number;
  onReady: () => void;
}) {
  const [width, setWidth] = useState(0);
  const center = tilePoint(latitude, longitude);
  const left = center.x - width / 2;
  const top = center.y - MAP_HEIGHT / 2;
  const tiles: { key: string; uri: string; x: number; y: number }[] = [];
  if (width > 0) {
    const max = 2 ** ZOOM;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++)
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + MAP_HEIGHT) / TILE); ty++) {
        if (ty < 0 || ty >= max) continue;
        const wrapped = ((tx % max) + max) % max;
        tiles.push({
          key: `${tx}-${ty}`,
          uri: `https://tile.openstreetmap.de/${ZOOM}/${wrapped}/${ty}.png`,
          x: tx * TILE - left,
          y: ty * TILE - top,
        });
      }
  }
  return (
    <View
      style={styles.map}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      accessibilityRole="image"
      accessibilityLabel="Bản đồ vị trí ca làm"
    >
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.uri }}
          style={[styles.tile, { left: tile.x, top: tile.y }]}
          onLoad={onReady}
        />
      ))}
      <View pointerEvents="none" style={styles.pin}>
        <View style={styles.pinHead} />
        <View style={styles.pinTip} />
      </View>
    </View>
  );
}

type Props = { location: string; latitude?: number | null; longitude?: number | null };
export function OsmLocationMap({ location, latitude, longitude }: Props) {
  const [mapReady, setMapReady] = useState(false);
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
  if (!hasCoordinates)
    return (
      <View style={styles.fallback}>
        <Text style={styles.fallbackText}>Chưa có tọa độ chính xác cho địa điểm này.</Text>
      </View>
    );
  const point = { latitude: latitude as number, longitude: longitude as number };
  async function openDirections() {
    const destination = `${point.latitude},${point.longitude}`;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Không thể mở bản đồ', 'Thiết bị không hỗ trợ mở liên kết chỉ đường.');
    }
  }
  return (
    <View style={styles.wrap}>
      <TileMap latitude={point.latitude} longitude={point.longitude} onReady={() => setMapReady(true)} />
      <View style={styles.footer}>
        <Text style={styles.location} numberOfLines={2}>
          ⌖ {location}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void openDirections();
          }}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Chỉ đường</Text>
        </Pressable>
      </View>
      <Text style={styles.attribution}>
        {mapReady ? '© OpenStreetMap contributors' : 'Đang tải bản đồ OpenStreetMap...'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
  },
  map: { height: MAP_HEIGHT, width: '100%', overflow: 'hidden', backgroundColor: '#eef0ea' },
  tile: { position: 'absolute', width: TILE, height: TILE },
  pin: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    marginLeft: -11,
    marginTop: -30,
    alignItems: 'center',
  },
  pinHead: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 4,
    borderColor: '#fff',
    backgroundColor: colors.magenta,
  },
  pinTip: { width: 4, height: 9, marginTop: -2, borderRadius: 2, backgroundColor: colors.magenta },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 10,
  },
  location: { flex: 1, color: colors.muted, fontSize: 12, lineHeight: 17 },
  button: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.magenta },
  buttonText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  attribution: { paddingHorizontal: 10, paddingBottom: 8, color: colors.muted, fontSize: 9 },
  fallback: { padding: 12, borderRadius: 10, backgroundColor: colors.blush },
  fallbackText: { color: colors.muted, fontSize: 12 },
});
