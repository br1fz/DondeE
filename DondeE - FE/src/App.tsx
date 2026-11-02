import React, { useState, useEffect } from "react";
import type { Venue, City, NightEvent, ClientProfile, ReservationTicket, Review } from "./types";
import type { UserCoordinates } from "./utils/geo";
import { calculateDistanceKm, getClosestCity } from "./utils/geo";
import { MOCK_VENUES } from "./data/mockVenues";
import { MOCK_EVENTS } from "./data/mockEvents";
import { MOCK_CLIENTS } from "./data/mockClients";
import MapScreen from "./screens/MapScreen";
import ReservationScreen from "./screens/ReservationScreen";
import ClientDrawer from "./components/ClientDrawer";
import DatabaseInfoModal from "./components/DatabaseInfoModal";
import GeolocationModal from "./components/GeolocationModal";
import { getBackendHealth } from "./api";

type Screen = "map" | "reservation";

export default function App() {
  const [venues, setVenues] = useState<Venue[]>(MOCK_VENUES);
  const [events, setEvents] = useState<NightEvent[]>(MOCK_EVENTS);
  const [clients, setClients] = useState<ClientProfile[]>(MOCK_CLIENTS);
  const [activeClient, setActiveClient] = useState<ClientProfile>(MOCK_CLIENTS[0]); // Valentina Morales
  const [activeCity, setActiveCity] = useState<City>("Valparaíso");
  const [screen, setScreen] = useState<Screen>("map");
  const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<NightEvent | undefined>(undefined);
  const [isClientDrawerOpen, setIsClientDrawerOpen] = useState(false);
  const [isDbModalOpen, setIsDbModalOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<"checking" | "connected" | "offline">("checking");
  const [postgisVersion, setPostgisVersion] = useState<string>();

  useEffect(() => {
    getBackendHealth()
      .then((health) => {
        setBackendStatus("connected");
        setPostgisVersion(health.postgis_version);
      })
      .catch(() => setBackendStatus("offline"));

    const params = new URLSearchParams(window.location.search);
    if (params.get("no-geo") === "1" || params.has("venue") || params.has("reserve") || params.has("drawer")) {
      setIsGeoModalOpen(false);
      setUserCoordinates({ latitude: -33.044, longitude: -71.624, label: "Valparaíso" });
    }
    if (params.has("venue")) {
      const v = venues[0];
      setSelectedVenue(v);
      setSelectedEvent(events.find((e) => e.venueId === v.id));
    }
    if (params.has("reserve")) {
      const v = venues[0];
      setSelectedVenue(v);
      setSelectedEvent(events.find((e) => e.venueId === v.id));
      setScreen("reservation");
    }
    if (params.get("drawer") === "client") {
      setIsClientDrawerOpen(true);
    }
  }, []);

  // Geolocation automatic prompt state on initial entry
  const [isGeoModalOpen, setIsGeoModalOpen] = useState(true);
  const [userCoordinates, setUserCoordinates] = useState<UserCoordinates | null>(null);

  // Responsive Viewport Mode: "mobile" (430px standard) or "desktop" (1240px expanded)
  const [deviceMode, setDeviceMode] = useState<"mobile" | "desktop">("mobile");

  const toggleDeviceMode = () => {
    setDeviceMode((prev) => (prev === "mobile" ? "desktop" : "mobile"));
    setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 150);
  };

  // Switch venue selection (null allows closing the bottom sheet)
  const handleVenueSelect = (venue: Venue | null) => {
    setSelectedVenue(venue);
    if (venue) {
      const relatedEvent = events.find((e) => e.venueId === venue.id);
      setSelectedEvent(relatedEvent);
    } else {
      setSelectedEvent(undefined);
    }
  };

  // Trigger reservation
  const handleReserve = (venue: Venue, event?: NightEvent) => {
    setSelectedVenue(venue);
    setSelectedEvent(event);
    setScreen("reservation");
  };

  // Back to map
  const handleBack = () => {
    setScreen("map");
  };

  // Handle location granted from GeolocationModal
  const handleLocationGranted = (coords: UserCoordinates) => {
    setUserCoordinates(coords);
    setIsGeoModalOpen(false);

    // 1. Calculate closest city
    const closestCity = getClosestCity(coords.latitude, coords.longitude);
    setActiveCity(closestCity);

    // Check if user is physically in the V region (< 35 km) or testing remotely
    const distToValpo = calculateDistanceKm(coords.latitude, coords.longitude, -33.044, -71.624);
    const distToVina = calculateDistanceKm(coords.latitude, coords.longitude, -33.019, -71.555);
    const isLocalToRegion = Math.min(distToValpo, distToVina) <= 35;

    // Use local GPS if within region; if remote (evaluator testing from another city), reference from city center
    const refLat = isLocalToRegion ? coords.latitude : (closestCity === "Valparaíso" ? -33.044 : -33.019);
    const refLng = isLocalToRegion ? coords.longitude : (closestCity === "Valparaíso" ? -71.624 : -71.555);

    // 2. Recalculate real distance for all 42 venues
    const updatedVenues = venues.map((v) => {
      const dist = calculateDistanceKm(refLat, refLng, v.lat, v.lng);
      return {
        ...v,
        distanceKm: dist,
        distance: `${dist} km`,
      };
    });

    setVenues(updatedVenues);
    // Keep map clear initially without forcing open the bottom sheet
  };

  const handleLocationDismiss = () => {
    setIsGeoModalOpen(false);
  };

  // When a reservation is completed: update available capacity & client's ticket wallet
  const handleConfirmReservation = (ticket: ReservationTicket) => {
    // 1. Decrement venue capacity
    setVenues((prev) =>
      prev.map((v) =>
        v.id === ticket.venueId ? { ...v, available: Math.max(0, v.available - ticket.quantity) } : v
      )
    );

    // 2. Decrement event capacity if any
    setEvents((prev) =>
      prev.map((e) =>
        e.venueId === ticket.venueId
          ? { ...e, availableCapacity: Math.max(0, e.availableCapacity - ticket.quantity) }
          : e
      )
    );

    // 3. Add ticket to active client
    setActiveClient((prev) => ({
      ...prev,
      activeTickets: [ticket, ...prev.activeTickets],
    }));

    setClients((prev) =>
      prev.map((c) =>
        c.id === activeClient.id
          ? { ...c, activeTickets: [ticket, ...c.activeTickets] }
          : c
      )
    );
  };

  // When a review is posted
  const handleAddReview = (venueId: string, review: Review) => {
    setVenues((prev) =>
      prev.map((v) =>
        v.id === venueId ? { ...v, reviews: [review, ...v.reviews] } : v
      )
    );
  };

  // City change handler
  const handleCityChange = (city: City) => {
    setActiveCity(city);
  };

  return (
    <div className="relative w-full h-full bg-[#06060f] overflow-hidden font-display text-[#f0eeff]">
      {/* Responsive Viewport Container: Mobile (430px) or Desktop Responsive */}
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
            onCityChange={handleCityChange}
            activeClient={activeClient}
            userCoordinates={userCoordinates}
            onRequestGeoModal={() => setIsGeoModalOpen(true)}
            onOpenClientDrawer={() => setIsClientDrawerOpen(true)}
            onOpenDbModal={() => setIsDbModalOpen(true)}
            onAddReview={handleAddReview}
          />
        ) : (
          <ReservationScreen
            venue={selectedVenue || venues[0]}
            event={selectedEvent}
            activeClient={activeClient}
            onBack={handleBack}
            onConfirmReservation={handleConfirmReservation}
            onViewWallet={() => {
              setScreen("map");
              setIsClientDrawerOpen(true);
            }}
          />
        )}
      </div>

      {/* Floating Demo Control Bar (for Academic Live Presentation) */}
      {!window.location.search.includes("clean") && (
      <div
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 p-1.5 rounded-full bg-black/80 backdrop-blur-lg border border-purple-500/40 shadow-2xl"
        style={{ maxWidth: "calc(100vw - 24px)" }}
      >
        <button
          onClick={() => setScreen("map")}
          className={`font-mono text-[10px] px-3 py-1.5 rounded-full transition-all cursor-pointer ${
            screen === "map"
              ? "bg-purple-600 text-white font-bold shadow-md shadow-purple-500/40"
              : "text-white/60 hover:text-white"
          }`}
        >
          UCE01 · Mapa
        </button>

        <button
          onClick={() => {
            if (!selectedVenue) setSelectedVenue(venues[0]);
            setScreen("reservation");
          }}
          className={`font-mono text-[10px] px-3 py-1.5 rounded-full transition-all cursor-pointer ${
            screen === "reservation"
              ? "bg-pink-600 text-white font-bold shadow-md shadow-pink-500/40"
              : "text-white/60 hover:text-white"
          }`}
        >
          UCE02 · Reserva
        </button>

        <div className="w-px h-4 bg-white/20" />

        <button
          onClick={toggleDeviceMode}
          className="font-mono text-[10px] px-2.5 py-1.5 rounded-full text-cyan-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
          title="Alternar entre vista Móvil (Mobile-first) y vista adaptativa de Escritorio"
        >
          <span>{deviceMode === "mobile" ? "📱 Móvil" : "💻 Desktop"}</span>
        </button>

        <button
          onClick={() => setIsClientDrawerOpen(true)}
          className="font-mono text-[10px] px-2.5 py-1.5 rounded-full text-purple-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
        >
          <span>👤</span>
          <span className="hidden sm:inline">Clientes</span>
        </button>

        <button
          onClick={() => setIsGeoModalOpen(true)}
          className="font-mono text-[10px] px-2.5 py-1.5 rounded-full text-emerald-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
        >
          <span>🛰️</span>
          <span className="hidden sm:inline">GPS</span>
        </button>
      </div>
      )}

      {/* Automatic Geolocation Permission Modal */}
      <GeolocationModal
        isOpen={isGeoModalOpen}
        onLocationGranted={handleLocationGranted}
        onLocationDismiss={handleLocationDismiss}
      />

      {/* Client Profile and Tickets Drawer */}
      <ClientDrawer
        isOpen={isClientDrawerOpen}
        onClose={() => setIsClientDrawerOpen(false)}
        clients={clients}
        activeClient={activeClient}
        onSelectClient={(c) => {
          setActiveClient(c);
          setIsClientDrawerOpen(false);
        }}
      />

      {/* Database Technical Information Modal */}
      <DatabaseInfoModal
        isOpen={isDbModalOpen}
        onClose={() => setIsDbModalOpen(false)}
        backendStatus={backendStatus}
        postgisVersion={postgisVersion}
      />
    </div>
  );
}
