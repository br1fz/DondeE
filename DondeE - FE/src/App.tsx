import React, { useState, useEffect, useCallback } from "react";
import type {
  AppNotification,
  AuthUser,
  City,
  NightEvent,
  ReservationTicket,
  Review,
  Venue,
} from "./types";
import type { UserCoordinates } from "./utils/geo";
import { calculateDistanceKm, getClosestCity } from "./utils/geo";
import { MOCK_VENUES } from "./data/mockVenues";
import { MOCK_EVENTS } from "./data/mockEvents";
import {
  fetchEventsApi,
  fetchMyReservationsApi,
  fetchSessionUserApi,
  fetchVenuesApi,
  logoutUserApi,
  type DbEventItem,
  type DbVenueItem,
} from "./api";
import MapScreen from "./screens/MapScreen";
import ReservationScreen from "./screens/ReservationScreen";
import ClientDrawer from "./components/ClientDrawer";
import GeolocationModal from "./components/GeolocationModal";
import AuthModal from "./components/AuthModal";
import HostDashboardModal from "./components/HostDashboardModal";
import AdminDashboardModal from "./components/AdminDashboardModal";
import ValidatorScannerModal from "./components/ValidatorScannerModal";
import ToastNotifications from "./components/ToastNotifications";

type Screen = "map" | "reservation";

const DEFAULT_VENUE_IMAGE =
  "https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=800&h=600&fit=crop&auto=format";
const DEFAULT_EVENT_IMAGE =
  "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&h=600&fit=crop&auto=format";

function hydrateVenues(dbVenues: DbVenueItem[], refLat: number, refLng: number): Venue[] {
  const mockById = new Map(MOCK_VENUES.map((v) => [v.id_recinto, v]));
  return dbVenues.map((dv) => {
    const mock = mockById.get(dv.id_recinto);
    const lat = Number(dv.lat ?? mock?.lat ?? -33.044);
    const lng = Number(dv.lng ?? mock?.lng ?? -71.624);
    const dist = calculateDistanceKm(refLat, refLng, lat, lng);
    const reviews: Review[] = dv.resenas
      ? dv.resenas.map((r, idx) => ({
          id: String(r.id_resena ?? `r-${dv.id_recinto}-${idx}`),
          userId: r.usuario?.id_usuario ? Number(r.usuario.id_usuario) : undefined,
          userName: r.usuario?.nombre ?? "Usuario DondeE",
          userEmail: "",
          rating: r.calificacion,
          comment: r.comentario,
          timeAgo: "verificada",
          date: r.fecha ?? "Reciente",
        }))
      : mock?.reviews ?? [];

    const city: Venue["city"] =
      dv.ciudad === "Santiago"
        ? "Santiago"
        : dv.ciudad === "Viña del Mar"
        ? "Viña del Mar"
        : "Valparaíso";

    return {
      id: mock?.id ?? `recinto-${dv.id_recinto}`,
      id_recinto: dv.id_recinto,
      name: dv.nombre_local,
      city,
      sector: dv.sector || mock?.sector || "Centro",
      address: dv.direccion,
      type: (dv.tipo || mock?.type || "pub") as "club" | "bar" | "pub",
      rating: Number(dv.rating ?? mock?.rating ?? 4.6),
      reviewsCount: Number(dv.reviews_count ?? reviews.length),
      distance: `${dist} km`,
      distanceKm: dist,
      capacity: Number(dv.aforo_total ?? mock?.capacity ?? 150),
      available: Number(dv.aforo_disponible ?? mock?.available ?? 40),
      price: Number(dv.precio_entrada ?? dv.price ?? mock?.price ?? 5000),
      genre: mock?.genre ?? "Música en Vivo · Nocturno",
      image: mock?.image ?? DEFAULT_VENUE_IMAGE,
      description: mock?.description ?? `${dv.nombre_local} en ${dv.sector || dv.ciudad}.`,
      schedule: mock?.schedule ?? "Jue a Sáb: 22:00 - 04:30",
      x: mock?.x ?? 50,
      y: mock?.y ?? 50,
      lat,
      lng,
      hot: mock?.hot ?? false,
      ticketProvider: mock?.ticketProvider ?? "Passline",
      modalidadEntradas: dv.modalidad_entradas ?? "NATIVO_DONDEE",
      urlBoleteriaExterna: dv.url_boleteria_externa ?? null,
      estadoValidacion: dv.estado_validacion ?? "APROBADO",
      patenteMunicipal: dv.patente_municipal,
      reviews,
    };
  });
}

function hydrateEvents(dbEvents: DbEventItem[], venuesList: Venue[]): NightEvent[] {
  const mockById = new Map(MOCK_EVENTS.map((e) => [e.id_evento, e]));
  const venueById = new Map(venuesList.map((v) => [v.id_recinto, v]));

  return dbEvents.map((de) => {
    const mock = mockById.get(de.id_evento);
    const v = venueById.get(de.id_recinto);
    const city: NightEvent["city"] =
      de.ciudad === "Santiago" || v?.city === "Santiago"
        ? "Santiago"
        : de.ciudad === "Viña del Mar" || v?.city === "Viña del Mar"
        ? "Viña del Mar"
        : "Valparaíso";
    return {
      id: mock?.id ?? `evt-${de.id_evento}`,
      id_evento: de.id_evento,
      venueId: v?.id ?? mock?.venueId ?? `recinto-${de.id_recinto}`,
      venueName: de.nombre_local || v?.name || mock?.venueName || "Local DondeE",
      city,
      title: de.titulo,
      description: de.descripcion,
      date: mock?.date ?? de.fecha_hora,
      time: mock?.time ?? "23:00",
      price: Number(de.precio_entrada ?? mock?.price ?? 0),
      genre: de.categoria_musical || mock?.genre || "Nocturno",
      totalCapacity: Number(de.aforo_total ?? mock?.totalCapacity ?? 150),
      availableCapacity: Number(de.aforo_disponible ?? mock?.availableCapacity ?? 30),
      estadoEvento: de.estado_evento ?? "APROBADO",
      stockCeroConfirmado: de.stock_cero_confirmado ?? false,
      djsOrArtists: de.artistas ?? mock?.djsOrArtists ?? [],
      bannerImage: de.banner_image ?? mock?.bannerImage ?? DEFAULT_EVENT_IMAGE,
      producer: de.productora ?? mock?.producer ?? de.nombre_local,
      ticketProvider: de.ticket_provider ?? mock?.ticketProvider ?? "Passline",
      hot: de.hot ?? mock?.hot ?? false,
    };
  });
}

export default function App() {
  const [venues, setVenues] = useState<Venue[]>(MOCK_VENUES);
  const [events, setEvents] = useState<NightEvent[]>(MOCK_EVENTS);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [tickets, setTickets] = useState<ReservationTicket[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [activeCity, setActiveCity] = useState<City>("Valparaíso");
  const [screen, setScreen] = useState<Screen>("map");
  const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<NightEvent | undefined>(undefined);

  const [isClientDrawerOpen, setIsClientDrawerOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register" | "link">("login");
  const [authHint, setAuthHint] = useState<string | null>(null);
  const [isHostPanelOpen, setIsHostPanelOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isValidatorPanelOpen, setIsValidatorPanelOpen] = useState(false);

  const [isGeoModalOpen, setIsGeoModalOpen] = useState(true);
  const [userCoordinates, setUserCoordinates] = useState<UserCoordinates | null>(null);
  const [deviceMode, setDeviceMode] = useState<"mobile" | "desktop">("mobile");

  const pushNotification = useCallback(
    (title: string, message: string, type: AppNotification["type"] = "info") => {
      const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setNotifications((prev) => [{ id, title, message, type }, ...prev.slice(0, 3)]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
      }, 5500);
    },
    []
  );

  const loadCatalogFromApi = useCallback(async (coords?: UserCoordinates | null) => {
    const refLat = coords?.latitude ?? -33.044;
    const refLng = coords?.longitude ?? -71.624;
    try {
      const [dbVenues, dbEvents] = await Promise.all([fetchVenuesApi(), fetchEventsApi()]);
      const hydratedVenues = hydrateVenues(dbVenues, refLat, refLng);
      const hydratedEvents = hydrateEvents(dbEvents, hydratedVenues);
      setVenues(hydratedVenues);
      setEvents(hydratedEvents);
    } catch {
      // Mantiene datos locales resilientes si la API está en arranque o modo offline
    }
  }, []);

  const loadMyTickets = useCallback(async () => {
    try {
      const rows = await fetchMyReservationsApi();
      setTickets(
        rows.map((r) => ({
          ticketId: r.ticket_code,
          ticketCodes: r.ticket_codes,
          entradasQr: r.entradas_qr,
          tipoRegistro: r.tipo_registro,
          id_reserva: r.id_reserva,
          venueId: `recinto-${r.id_recinto}`,
          venueName: r.nombre_local,
          city:
            r.ciudad_local === "Santiago"
              ? "Santiago"
              : r.ciudad_local === "Viña del Mar"
              ? "Viña del Mar"
              : "Valparaíso",
          address: r.direccion_local,
          eventTitle: r.titulo_evento,
          eventDate: r.fecha_evento,
          quantity: r.cantidad_entradas,
          unitPrice: Math.round(r.total_pagado / Math.max(1, r.cantidad_entradas)),
          serviceFee: 0,
          totalPaid: r.total_pagado,
          purchaseDate: new Date(r.fecha_reserva).toLocaleDateString("es-CL"),
          qrCodeUrl: r.qrDataUrl ?? null,
          provider: "Passline",
          status: r.estado_pago,
        }))
      );
    } catch {
      setTickets([]);
    }
  }, []);

  useEffect(() => {
    loadCatalogFromApi();

    fetchSessionUserApi()
      .then((res) => {
        setAuthUser(res.user);
        loadMyTickets();
      })
      .catch(() => {
        setAuthUser(null);
      });

    const params = new URLSearchParams(window.location.search);
    if (params.get("no-geo") === "1" || params.has("venue") || params.has("reserve") || params.has("drawer")) {
      setIsGeoModalOpen(false);
      setUserCoordinates({ latitude: -33.044, longitude: -71.624, label: "Valparaíso" });
    }
    if (params.get("drawer") === "client") {
      setIsClientDrawerOpen(true);
    }
  }, [loadCatalogFromApi, loadMyTickets]);

  const toggleDeviceMode = () => {
    setDeviceMode((prev) => (prev === "mobile" ? "desktop" : "mobile"));
    setTimeout(() => window.dispatchEvent(new Event("resize")), 150);
  };

  const handleVenueSelect = (venue: Venue | null) => {
    setSelectedVenue(venue);
    if (venue) {
      setSelectedEvent(events.find((e) => e.venueId === venue.id));
    } else {
      setSelectedEvent(undefined);
    }
  };

  const handleReserve = (venue: Venue, event?: NightEvent) => {
    if (!authUser) {
      setSelectedVenue(venue);
      setSelectedEvent(event);
      setAuthMode("login");
      setIsAuthModalOpen(true);
      pushNotification(
        "Cuenta requerida",
        "Inicia sesión o regístrate para reservar entradas y recibir tu QR por correo.",
        "info"
      );
      return;
    }
    setSelectedVenue(venue);
    setSelectedEvent(event);
    setScreen("reservation");
  };

  const handleLocationGranted = (coords: UserCoordinates) => {
    setUserCoordinates(coords);
    setIsGeoModalOpen(false);

    const closestCity = getClosestCity(coords.latitude, coords.longitude);
    setActiveCity(closestCity);

    const distToValpo = calculateDistanceKm(coords.latitude, coords.longitude, -33.044, -71.624);
    const distToVina = calculateDistanceKm(coords.latitude, coords.longitude, -33.019, -71.555);
    const distToScl = calculateDistanceKm(coords.latitude, coords.longitude, -33.4378, -70.6504);
    const isLocalToRegion = Math.min(distToValpo, distToVina, distToScl) <= 35;

    const fallbackCityCoords =
      closestCity === "Santiago"
        ? { lat: -33.4378, lng: -70.6504 }
        : closestCity === "Viña del Mar"
        ? { lat: -33.019, lng: -71.555 }
        : { lat: -33.044, lng: -71.624 };

    const refLat = isLocalToRegion ? coords.latitude : fallbackCityCoords.lat;
    const refLng = isLocalToRegion ? coords.longitude : fallbackCityCoords.lng;

    setVenues((prev) =>
      prev.map((v) => {
        const dist = calculateDistanceKm(refLat, refLng, v.lat, v.lng);
        return { ...v, distanceKm: dist, distance: `${dist} km` };
      })
    );
  };

  const handleConfirmReservation = (ticket: ReservationTicket, remainingStock: number) => {
    setVenues((prev) =>
      prev.map((v) => (v.id === ticket.venueId ? { ...v, available: remainingStock } : v))
    );
    setEvents((prev) =>
      prev.map((e) => (e.venueId === ticket.venueId ? { ...e, availableCapacity: remainingStock } : e))
    );
    setTickets((prev) => [ticket, ...prev]);
    loadCatalogFromApi(userCoordinates);
  };

  const handleAddReview = (venueId: string, review: Review) => {
    setVenues((prev) =>
      prev.map((v) =>
        v.id === venueId ? { ...v, reviews: [review, ...v.reviews], reviewsCount: v.reviewsCount + 1 } : v
      )
    );
    setSelectedVenue((prev) =>
      prev && prev.id === venueId
        ? { ...prev, reviews: [review, ...prev.reviews], reviewsCount: prev.reviewsCount + 1 }
        : prev
    );
  };

  const handleUpdateReview = (venueId: string, updatedReview: Review) => {
    const patchVenue = (v: Venue): Venue => {
      if (v.id !== venueId) return v;
      const reviews = v.reviews.map((r) => (r.id === updatedReview.id ? updatedReview : r));
      const rating =
        reviews.length > 0
          ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
          : v.rating;
      return { ...v, reviews, rating };
    };
    setVenues((prev) => prev.map(patchVenue));
    setSelectedVenue((prev) => (prev ? patchVenue(prev) : prev));
  };

  const handleDeleteReview = (venueId: string, reviewId: string) => {
    const patchVenue = (v: Venue): Venue => {
      if (v.id !== venueId) return v;
      const reviews = v.reviews.filter((r) => r.id !== reviewId);
      const rating =
        reviews.length > 0
          ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
          : 4.5;
      return { ...v, reviews, reviewsCount: reviews.length, rating };
    };
    setVenues((prev) => prev.map(patchVenue));
    setSelectedVenue((prev) => (prev ? patchVenue(prev) : prev));
  };

  const handleAuthenticated = (user: AuthUser) => {
    setAuthUser(user);
    setAuthHint(null);
    loadMyTickets();
    pushNotification("Sesión iniciada", `Bienvenido/a, ${user.nombre} (${user.rol}).`, "success");
  };

  const handleLogout = async () => {
    await logoutUserApi().catch(() => undefined);
    setAuthUser(null);
    setTickets([]);
    setIsClientDrawerOpen(false);
    setIsHostPanelOpen(false);
    setIsAdminPanelOpen(false);
    setIsValidatorPanelOpen(false);
    pushNotification("Sesión cerrada", "Has cerrado sesión de forma segura.", "info");
  };

  return (
    <div className="relative w-full h-full bg-[#06060f] overflow-hidden font-display text-[#f0eeff]">
      <ToastNotifications
        notifications={notifications}
        onDismiss={(id) => setNotifications((prev) => prev.filter((n) => n.id !== id))}
      />

      <div
        className={`relative w-full h-full mx-auto overflow-hidden transition-all duration-300 shadow-2xl ${
          deviceMode === "mobile"
            ? "max-w-[430px] border-x border-purple-500/10"
            : "max-w-[1240px] border-x border-purple-500/20"
        }`}
      >
        {screen === "map" ? (
          <MapScreen
            venues={venues}
            events={events}
            selectedVenue={selectedVenue}
            onVenueSelect={handleVenueSelect}
            onReserve={handleReserve}
            activeCity={activeCity}
            onCityChange={setActiveCity}
            authUser={authUser}
            ticketsCount={tickets.length}
            userCoordinates={userCoordinates}
            onRequestGeoModal={() => setIsGeoModalOpen(true)}
            onOpenClientDrawer={() => setIsClientDrawerOpen(true)}
            onRequireAuth={(hint) => {
              setAuthMode("login");
              setAuthHint(hint ?? null);
              setIsAuthModalOpen(true);
            }}
            onAddReview={handleAddReview}
            onUpdateReview={handleUpdateReview}
            onDeleteReview={handleDeleteReview}
            onNotify={pushNotification}
          />
        ) : authUser ? (
          <ReservationScreen
            venue={selectedVenue || venues[0]}
            event={selectedEvent}
            authUser={authUser}
            onBack={() => setScreen("map")}
            onConfirmReservation={handleConfirmReservation}
            onViewWallet={() => {
              setScreen("map");
              setIsClientDrawerOpen(true);
            }}
            onNotify={pushNotification}
          />
        ) : null}
      </div>

      {/* Floating Navigation & Role Bar */}
      {!window.location.search.includes("clean") && (
        <div
          className="fixed bottom-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 p-1 rounded-full bg-black/85 backdrop-blur-lg border border-purple-500/40 shadow-2xl"
          style={{ maxWidth: "calc(100vw - 24px)" }}
        >
          <button
            onClick={() => setScreen("map")}
            className={`font-mono text-[9px] px-2.5 py-1 rounded-full transition-all cursor-pointer ${
              screen === "map"
                ? "bg-purple-600 text-white font-bold shadow-md shadow-purple-500/40"
                : "text-white/65 hover:text-white"
            }`}
          >
            Mapa
          </button>

          <button
            onClick={toggleDeviceMode}
            className="font-mono text-[9px] px-2 py-1 rounded-full text-cyan-300 hover:text-white transition-colors cursor-pointer"
            title="Alternar entre vista Móvil y Escritorio"
          >
            {deviceMode === "mobile" ? "📱 Móvil" : "💻 Desktop"}
          </button>

          {authUser && (authUser.rol === "HOST" || authUser.rol === "ADMIN") && (
            <button
              onClick={() => setIsHostPanelOpen(true)}
              className="font-mono text-[9px] px-2 py-1 rounded-full bg-pink-600/30 text-pink-200 hover:bg-pink-600/50 border border-pink-400/30 cursor-pointer"
            >
              🏛️ Local
            </button>
          )}

          {authUser &&
            (authUser.rol === "VALIDADOR" || authUser.rol === "HOST" || authUser.rol === "ADMIN") && (
              <button
                onClick={() => setIsValidatorPanelOpen(true)}
                className="font-mono text-[9px] px-2 py-1 rounded-full bg-emerald-600/30 text-emerald-200 hover:bg-emerald-600/50 border border-emerald-400/30 cursor-pointer"
              >
                📱 Puerta
              </button>
            )}

          {authUser && authUser.rol === "ADMIN" && (
            <button
              onClick={() => setIsAdminPanelOpen(true)}
              className="font-mono text-[9px] px-2 py-1 rounded-full bg-cyan-600/30 text-cyan-200 hover:bg-cyan-600/50 border border-cyan-400/30 cursor-pointer"
            >
              🛡️ Admin
            </button>
          )}

          <button
            onClick={() => {
              if (authUser) {
                setIsClientDrawerOpen(true);
              } else {
                setAuthMode("login");
                setAuthHint(null);
                setIsAuthModalOpen(true);
              }
            }}
            className="font-mono text-[9px] px-2.5 py-1 rounded-full text-purple-200 hover:text-white transition-colors cursor-pointer"
          >
            {authUser ? `🎟️ ${authUser.nombre.split(" ")[0]}` : "🔐 Acceder"}
          </button>
        </div>
      )}

      <GeolocationModal
        isOpen={isGeoModalOpen}
        onLocationGranted={handleLocationGranted}
        onLocationDismiss={() => setIsGeoModalOpen(false)}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authMode}
        authUser={authUser}
        contextHint={authHint}
        onClose={() => {
          setIsAuthModalOpen(false);
          setAuthHint(null);
        }}
        onAuthenticated={handleAuthenticated}
      />

      <ClientDrawer
        isOpen={isClientDrawerOpen}
        onClose={() => setIsClientDrawerOpen(false)}
        authUser={authUser}
        tickets={tickets}
        onOpenAuth={(mode) => {
          setAuthMode(mode);
          setAuthHint(null);
          setIsAuthModalOpen(true);
        }}
        onLogout={handleLogout}
        onOpenHostPanel={() => setIsHostPanelOpen(true)}
        onOpenValidatorPanel={() => setIsValidatorPanelOpen(true)}
        onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
        onNotify={pushNotification}
      />

      {authUser && (authUser.rol === "HOST" || authUser.rol === "ADMIN") && (
        <HostDashboardModal
          isOpen={isHostPanelOpen}
          onClose={() => setIsHostPanelOpen(false)}
          authUser={authUser}
          onDataChanged={() => loadCatalogFromApi(userCoordinates)}
          onOpenValidatorScanner={() => {
            setIsHostPanelOpen(false);
            setIsValidatorPanelOpen(true);
          }}
          onNotify={pushNotification}
        />
      )}

      {authUser &&
        (authUser.rol === "VALIDADOR" || authUser.rol === "HOST" || authUser.rol === "ADMIN") && (
          <ValidatorScannerModal
            isOpen={isValidatorPanelOpen}
            onClose={() => setIsValidatorPanelOpen(false)}
            authUser={authUser}
            onNotify={pushNotification}
          />
        )}

      {authUser && authUser.rol === "ADMIN" && (
        <AdminDashboardModal
          isOpen={isAdminPanelOpen}
          onClose={() => setIsAdminPanelOpen(false)}
          authUser={authUser}
          onDataChanged={() => loadCatalogFromApi(userCoordinates)}
          onNotify={pushNotification}
        />
      )}
    </div>
  );
}
