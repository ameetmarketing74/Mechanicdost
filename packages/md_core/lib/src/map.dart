import 'package:material_ui/material_ui.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import 'theme.dart';

/// Development default. A production tile address (for example Google Map Tiles) is passed at build time.
const _tiles = String.fromEnvironment('MAP_TILES', defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
const _credit = String.fromEnvironment('MAP_CREDIT', defaultValue: '© OpenStreetMap contributors');

/// The truck, and the mechanic when one is on the way.
class JobMap extends StatelessWidget {
  const JobMap({super.key, required this.truck, this.mechanic, this.radiusKm, this.onMoved, this.bottomInset = 0});
  final LatLng truck;
  final LatLng? mechanic;
  final double? radiusKm;

  /// When set, the map is a picker: the pin stays in the centre and this reports where it points.
  final ValueChanged<LatLng>? onMoved;
  final double bottomInset;

  @override
  Widget build(BuildContext context) {
    final picker = onMoved != null;
    final fit = mechanic != null
        ? CameraFit.coordinates(coordinates: [truck, mechanic!], padding: EdgeInsets.fromLTRB(70, 90, 70, 60 + bottomInset), maxZoom: 15)
        : radiusKm != null
            ? CameraFit.bounds(bounds: LatLngBounds(const Distance().offset(truck, radiusKm! * 1400, 315), const Distance().offset(truck, radiusKm! * 1400, 135)), padding: EdgeInsets.only(bottom: bottomInset))
            : null;
    return Stack(children: [
      FlutterMap(
        // Refit when the search widens or a mechanic appears, but not on every position update.
        key: ValueKey('$radiusKm-${mechanic != null}'),
        options: MapOptions(
          initialCenter: truck, initialZoom: picker ? 16 : 14, initialCameraFit: fit, backgroundColor: const Color(0xFFE9EFEB),
          interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
          onPositionChanged: picker ? (camera, _) => onMoved!(camera.center) : null,
        ),
        children: [
          TileLayer(urlTemplate: _tiles, userAgentPackageName: 'com.ameetpandey.mechanicdost'),
          if (radiusKm != null)
            CircleLayer(circles: [CircleMarker(point: truck, radius: radiusKm! * 1000, useRadiusInMeter: true, color: MdColors.green.withValues(alpha: .12), borderColor: MdColors.green, borderStrokeWidth: 2)]),
          if (mechanic != null) PolylineLayer(polylines: [Polyline(points: [mechanic!, truck], color: MdColors.green, strokeWidth: 4, pattern: StrokePattern.dashed(segments: const [12, 8]))]),
          if (!picker)
            MarkerLayer(markers: [
              Marker(point: truck, width: 52, height: 52, child: const MapPin(icon: Icons.local_shipping_rounded, color: MdColors.red)),
              if (mechanic != null) Marker(point: mechanic!, width: 52, height: 52, child: const MapPin(icon: Icons.build_rounded, color: MdColors.green)),
            ]),
          Align(alignment: Alignment.topLeft, child: SafeArea(child: Container(margin: const EdgeInsets.only(left: 6, top: 2), padding: const EdgeInsets.symmetric(horizontal: 4), color: Colors.white70, child: const Text(_credit, style: TextStyle(fontSize: 10))))),
        ],
      ),
      if (picker) const IgnorePointer(child: Center(child: Padding(padding: EdgeInsets.only(bottom: 48), child: Icon(Icons.location_on_rounded, size: 56, color: MdColors.red)))),
    ]);
  }
}

class MapPin extends StatelessWidget {
  const MapPin({super.key, required this.icon, required this.color});
  final IconData icon;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(color: color, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3), boxShadow: const [BoxShadow(color: Color(0x40000000), blurRadius: 8, offset: Offset(0, 3))]),
        child: Icon(icon, color: Colors.white, size: 24),
      );
}
