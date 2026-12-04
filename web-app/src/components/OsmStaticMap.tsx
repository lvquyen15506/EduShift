'use client';
type Props = { latitude: number; longitude: number; title?: string };
const zoom = 15;
function tilePosition(latitude: number, longitude: number) {
  const scale = 2 ** zoom;
  const x = ((longitude + 180) / 360) * scale;
  const y = ((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2) * scale;
  return {
    tileX: Math.floor(x),
    tileY: Math.floor(y),
    fractionX: x - Math.floor(x),
    fractionY: y - Math.floor(y),
  };
}
export default function OsmStaticMap({ latitude, longitude, title = 'Vị trí đã chọn' }: Props) {
  const position = tilePosition(latitude, longitude);
  return (
    <div className="osm-static-map" role="img" aria-label={title}>
      {[-1, 0, 1].flatMap((offsetY) =>
        [-1, 0, 1].map((offsetX) => (
          // OpenStreetMap tiles are dynamic external URLs that should not be proxied through Next image optimization.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={offsetX + ':' + offsetY}
            className="osm-static-tile"
            alt=""
            src={
              'https://tile.openstreetmap.de/' +
              zoom +
              '/' +
              (position.tileX + offsetX) +
              '/' +
              (position.tileY + offsetY) +
              '.png'
            }
            style={{
              left: 'calc(50% + ' + ((offsetX - position.fractionX) * 256).toFixed(2) + 'px)',
              top: 'calc(50% + ' + ((offsetY - position.fractionY) * 256).toFixed(2) + 'px)',
            }}
          />
        )),
      )}
      <span className="osm-static-marker" aria-hidden="true">
        ●
      </span>
      <span className="osm-static-attribution">© OpenStreetMap contributors</span>
    </div>
  );
}
