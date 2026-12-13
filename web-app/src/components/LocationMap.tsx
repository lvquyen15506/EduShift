'use client';
import OsmStaticMap from './OsmStaticMap';
type LocationMapProps = { location: string; latitude?: number | null; longitude?: number | null };
export default function LocationMap({ location, latitude, longitude }: LocationMapProps) {
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
  const query = hasCoordinates ? String(latitude) + ',' + String(longitude) : location;
  const directions = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query);
  return (
    <div className="location-map">
      <div className="location-map-head">
        <span>⌖ {location}</span>
        <a href={directions} target="_blank" rel="noreferrer">
          Chỉ đường với Google Maps ↗︎
        </a>
      </div>
      {hasCoordinates ? (
        <OsmStaticMap
          latitude={latitude as number}
          longitude={longitude as number}
          title={'Bản đồ ' + location}
        />
      ) : (
        <a
          className="location-map-search"
          href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(location)}
          target="_blank"
          rel="noreferrer"
        >
          Mở địa điểm trên Google Maps ↗︎
        </a>
      )}
    </div>
  );
}
