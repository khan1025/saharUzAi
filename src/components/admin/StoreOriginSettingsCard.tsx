import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Save,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Crosshair,
  RefreshCw,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { StoreOriginConfig } from '../../types';
import { db } from '../../services/database';
import { geoService } from '../../services/geoService';
import { useApp } from '../../context/AppContext';

interface StoreOriginSettingsCardProps {
  canEdit?: boolean;
}

export const StoreOriginSettingsCard: React.FC<StoreOriginSettingsCardProps> = ({
  canEdit = true,
}) => {
  const { showToast } = useApp();
  const [origin, setOrigin] = useState<StoreOriginConfig>(() => db.getStoreOrigin());
  const [latInput, setLatInput] = useState<string>(() => String(db.getStoreOrigin().latitude));
  const [lonInput, setLonInput] = useState<string>(() => String(db.getStoreOrigin().longitude));
  const [landmark, setLandmark] = useState<string>(
    () => db.getStoreOrigin().landmark || 'Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi'
  );
  const [street, setStreet] = useState<string>(() => db.getStoreOrigin().street || 'Sahovat ko‘chasi');
  const [neighborhood, setNeighborhood] = useState<string>(() => db.getStoreOrigin().neighborhood || 'Amir Temur');
  const [tileMode, setTileMode] = useState<'street' | 'satellite'>('satellite');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  // Hydrate authoritative store origin from server on mount
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    geoService
      .fetchStoreOrigin()
      .then((fresh) => {
        if (!active || !fresh) return;
        setOrigin(fresh);
        setLatInput(String(fresh.latitude));
        setLonInput(String(fresh.longitude));
        setLandmark(fresh.landmark || 'Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi');
        setStreet(fresh.street || 'Sahovat ko‘chasi');
        setNeighborhood(fresh.neighborhood || 'Amir Temur');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Initialize interactive Leaflet map with draggable pin
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const initialLat = parseFloat(latInput) || origin.latitude || 41.47127;
    const initialLon = parseFloat(lonInput) || origin.longitude || 69.57564;

    if (!mapRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: false,
      }).setView([initialLat, initialLon], 17);

      const pinIcon = L.divIcon({
        className: 'sahar-store-origin-pin',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <div style="background:#E51F2B;color:white;padding:4px 9px;border-radius:10px;font-size:10px;font-weight:900;white-space:nowrap;border:2px solid white;box-shadow:0 6px 14px rgba(229,31,43,0.45);">
              SAHAR.UZ DO‘KONI
            </div>
            <div style="width:14px;height:14px;border-radius:50%;background:#E51F2B;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4);margin-top:2px;"></div>
          </div>
        `,
        iconSize: [14, 14],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([initialLat, initialLon], {
        icon: pinIcon,
        draggable: canEdit,
      }).addTo(map);

      if (canEdit) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          setLatInput(pos.lat.toFixed(6));
          setLonInput(pos.lng.toFixed(6));
        });

        map.on('click', (e: L.LeafletMouseEvent) => {
          const { lat, lng } = e.latlng;
          marker.setLatLng([lat, lng]);
          setLatInput(lat.toFixed(6));
          setLonInput(lng.toFixed(6));
        });
      }

      mapRef.current = map;
      markerRef.current = marker;

      setTimeout(() => {
        try {
          map.invalidateSize();
        } catch {}
      }, 200);
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
        tileLayerRef.current = null;
      }
    };
  }, [canEdit]);

  // Switch tile layer (Satellite vs Street) so Super Admin can pinpoint the exact storefront opposite the dormitory
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const url =
      tileMode === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    tileLayerRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(map);
  }, [tileMode]);

  // Sync marker position when coordinates change via inputs or server load
  useEffect(() => {
    const lat = parseFloat(latInput);
    const lon = parseFloat(lonInput);
    if (isNaN(lat) || isNaN(lon) || !markerRef.current || !mapRef.current) return;
    markerRef.current.setLatLng([lat, lon]);
  }, [latInput, lonInput]);

  const handleRecenterOnPin = () => {
    const lat = parseFloat(latInput);
    const lon = parseFloat(lonInput);
    if (!isNaN(lat) && !isNaN(lon) && mapRef.current) {
      mapRef.current.setView([lat, lon], 18, { animate: true });
    }
  };

  const handleSaveStoreOrigin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      showToast('Faqat Super Admin do‘konning doimiy GPS nuqtasini o‘zgartira oladi', 'warning');
      return;
    }

    const lat = parseFloat(latInput);
    const lon = parseFloat(lonInput);

    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 || (lat === 0 && lon === 0)) {
      showToast('Yaroqli GPS koordinatalarini (Latitude va Longitude) kiriting', 'warning');
      return;
    }

    setIsSaving(true);
    const fullAddress = `Chirchiq shahri, ${neighborhood.trim() || 'Amir Temur'} mahallasi, ${street.trim() || 'Sahovat ko‘chasi'} (${landmark.trim() || 'Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi'})`;
    const res = await geoService.saveStoreOrigin({
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lon.toFixed(6)),
      name: 'SAHAR.UZ Do‘koni',
      country: 'Uzbekistan',
      region: 'Tashkent Region',
      city: 'Chirchiq',
      neighborhood: neighborhood.trim() || 'Amir Temur',
      street: street.trim() || 'Sahovat ko‘chasi',
      landmark: landmark.trim() || 'Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi',
      fullAddress,
      isPinVerified: true,
    });
    setIsSaving(false);

    if (res.success && res.storeOrigin) {
      setOrigin(res.storeOrigin);
      setLatInput(String(res.storeOrigin.latitude));
      setLonInput(String(res.storeOrigin.longitude));
      showToast('SAHAR.UZ do‘konining doimiy GPS manzili saqlandi! Barcha buyurtmalar endi shu nuqtadan hisoblanadi.', 'success');
    } else {
      showToast(res.error || 'Do‘kon GPS nuqtasini saqlab bo‘lmadi', 'warning');
    }
  };

  return (
    <form
      onSubmit={handleSaveStoreOrigin}
      id="store-origin-settings-card"
      className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-2xs space-y-5"
    >
      {/* Header */}
      <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#E51F2B]" />
            <span>SAHAR.UZ Do‘konining Doimiy Boshlang‘ich Manzili (Fixed Store Origin)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Barcha buyurtmalar uchun masofa, ETA va navigatsiya marshruti faqat shu aniq GPS nuqtadan boshlanadi.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {origin.isPinVerified ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Tasdiqlangan aniq GPS</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Xaritada aniq nuqtani belgilang</span>
            </span>
          )}
        </div>
      </div>

      {/* Official Structured Store Address Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 text-xs">
        <div>
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Davlat / Viloyat / Shahar</span>
          <span className="font-bold text-slate-800">Uzbekistan, Toshkent viloyati, Chirchiq</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Mahalla va Ko‘cha</span>
          <span className="font-bold text-slate-800">{neighborhood} mahallasi, {street}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Mo‘ljal (Landmark)</span>
          <span className="font-bold text-slate-800">{landmark}</span>
        </div>
      </div>

      {/* Interactive Map Picker */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-[#E51F2B]" />
            <span>
              {canEdit
                ? 'Xaritada SAHAR.UZ do‘konining aniq binosini bosing yoki qizil markerni sudrab joylashtiring:'
                : 'SAHAR.UZ do‘konining tasdiqlangan GPS nuqtasi:'}
            </span>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTileMode((m) => (m === 'satellite' ? 'street' : 'satellite'))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{tileMode === 'satellite' ? 'Ko‘cha xaritasi' : 'Sputnik (Aniq bino)'}</span>
            </button>
            <button
              type="button"
              onClick={handleRecenterOnPin}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Markazlashtirish</span>
            </button>
          </div>
        </div>

        <div className="relative h-72 w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-inner">
          <div ref={mapContainerRef} className="w-full h-full z-10" />
          {isLoading && (
            <div className="absolute inset-0 z-20 bg-white/60 backdrop-blur-xs flex items-center justify-center">
              <RefreshCw className="w-5 h-5 animate-spin text-[#E51F2B]" />
            </div>
          )}
        </div>
      </div>

      {/* Exact Coordinates & Landmark Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Do‘kon Latitude (Kenglik) *
          </label>
          <input
            type="number"
            step="0.000001"
            required
            disabled={!canEdit}
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 disabled:opacity-60"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Do‘kon Longitude (Uzunlik) *
          </label>
          <input
            type="number"
            step="0.000001"
            required
            disabled={!canEdit}
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 disabled:opacity-60"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Mahalla / Ko‘cha
          </label>
          <input
            type="text"
            disabled={!canEdit}
            value={street}
            onChange={(e) => setStreet(e.target.value)}
            placeholder="Sahovat ko‘chasi"
            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 disabled:opacity-60"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Mo‘ljal (Landmark)
          </label>
          <input
            type="text"
            disabled={!canEdit}
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="Chirchiq davlat pedagogika universiteti talabalar yotoqxonasi ro‘parasi"
            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 disabled:opacity-60"
          />
        </div>
      </div>

      {/* Footer Info & Save Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            {origin.updatedAt
              ? `Oxirgi yangilanish: ${new Date(origin.updatedAt).toLocaleString('uz-UZ')} (${origin.updatedBy || 'Super Admin'})`
              : 'Admin yoki kuryer GPS manzili boshlang‘ich nuqta sifatida ishlatilmaydi.'}
          </span>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 bg-[#E51F2B] hover:bg-[#c71722] disabled:opacity-60 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer shrink-0"
          >
            {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Do‘kon GPS manzilini saqlash</span>
          </button>
        )}
      </div>
    </form>
  );
};
