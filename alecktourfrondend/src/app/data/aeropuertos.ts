/**
 * Coordenadas de los aeropuertos más comunes en las rutas de Alik Tours.
 * Las usa el mapa animado de la ruta (origen → destino) y ayuda al buscador
 * a reconocer una ciudad escrita sin tildes o por su nombre en inglés.
 * Si una oferta usa un aeropuerto que no está aquí, el mapa simplemente
 * no se muestra: nada se rompe.
 */

export interface Aeropuerto {
  iata: string;
  ciudad: string;
  pais: string;
  aeropuerto: string;
  lat: number;
  lon: number;
}

export const AEROPUERTOS: Aeropuerto[] = [
  { iata: "BOG", ciudad: "Bogotá", pais: "Colombia", aeropuerto: "El Dorado", lat: 4.7016, lon: -74.1469 },
  { iata: "MDE", ciudad: "Medellín", pais: "Colombia", aeropuerto: "José María Córdova (Rionegro)", lat: 6.1645, lon: -75.4231 },
  { iata: "EOH", ciudad: "Medellín", pais: "Colombia", aeropuerto: "Olaya Herrera", lat: 6.2205, lon: -75.5906 },
  { iata: "CLO", ciudad: "Cali", pais: "Colombia", aeropuerto: "Alfonso Bonilla Aragón", lat: 3.5432, lon: -76.3816 },
  { iata: "CTG", ciudad: "Cartagena", pais: "Colombia", aeropuerto: "Rafael Núñez", lat: 10.4424, lon: -75.5130 },
  { iata: "BAQ", ciudad: "Barranquilla", pais: "Colombia", aeropuerto: "Ernesto Cortissoz", lat: 10.8896, lon: -74.7808 },
  { iata: "SMR", ciudad: "Santa Marta", pais: "Colombia", aeropuerto: "Simón Bolívar", lat: 11.1196, lon: -74.2306 },
  { iata: "ADZ", ciudad: "San Andrés", pais: "Colombia", aeropuerto: "Gustavo Rojas Pinilla", lat: 12.5836, lon: -81.7112 },
  { iata: "PVA", ciudad: "Providencia", pais: "Colombia", aeropuerto: "El Embrujo", lat: 13.3569, lon: -81.3583 },
  { iata: "PEI", ciudad: "Pereira", pais: "Colombia", aeropuerto: "Matecaña", lat: 4.8127, lon: -75.7395 },
  { iata: "AXM", ciudad: "Armenia", pais: "Colombia", aeropuerto: "El Edén", lat: 4.4527, lon: -75.7664 },
  { iata: "MZL", ciudad: "Manizales", pais: "Colombia", aeropuerto: "La Nubia", lat: 5.0296, lon: -75.4647 },
  { iata: "BGA", ciudad: "Bucaramanga", pais: "Colombia", aeropuerto: "Palonegro", lat: 7.1265, lon: -73.1848 },
  { iata: "CUC", ciudad: "Cúcuta", pais: "Colombia", aeropuerto: "Camilo Daza", lat: 7.9276, lon: -72.5115 },
  { iata: "LET", ciudad: "Leticia", pais: "Colombia", aeropuerto: "Alfredo Vásquez Cobo", lat: -4.1936, lon: -69.9432 },
  { iata: "MTR", ciudad: "Montería", pais: "Colombia", aeropuerto: "Los Garzones", lat: 8.8237, lon: -75.8258 },
  { iata: "PSO", ciudad: "Pasto", pais: "Colombia", aeropuerto: "Antonio Nariño", lat: 1.3962, lon: -77.2915 },
  { iata: "NVA", ciudad: "Neiva", pais: "Colombia", aeropuerto: "Benito Salas", lat: 2.9502, lon: -75.2940 },
  { iata: "VUP", ciudad: "Valledupar", pais: "Colombia", aeropuerto: "Alfonso López Pumarejo", lat: 10.4350, lon: -73.2495 },
  { iata: "RCH", ciudad: "Riohacha", pais: "Colombia", aeropuerto: "Almirante Padilla", lat: 11.5262, lon: -72.9260 },
  { iata: "IBE", ciudad: "Ibagué", pais: "Colombia", aeropuerto: "Perales", lat: 4.4216, lon: -75.1333 },
  { iata: "VVC", ciudad: "Villavicencio", pais: "Colombia", aeropuerto: "La Vanguardia", lat: 4.1679, lon: -73.6138 },
  { iata: "EYP", ciudad: "Yopal", pais: "Colombia", aeropuerto: "El Alcaraván", lat: 5.3191, lon: -72.3840 },
  { iata: "UIB", ciudad: "Quibdó", pais: "Colombia", aeropuerto: "El Caraño", lat: 5.6908, lon: -76.6412 },
  { iata: "CZU", ciudad: "Corozal", pais: "Colombia", aeropuerto: "Las Brujas", lat: 9.3327, lon: -75.2856 },
  { iata: "MIA", ciudad: "Miami", pais: "Estados Unidos", aeropuerto: "Internacional de Miami", lat: 25.7959, lon: -80.2870 },
  { iata: "FLL", ciudad: "Fort Lauderdale", pais: "Estados Unidos", aeropuerto: "Fort Lauderdale-Hollywood", lat: 26.0726, lon: -80.1527 },
  { iata: "MCO", ciudad: "Orlando", pais: "Estados Unidos", aeropuerto: "Internacional de Orlando", lat: 28.4312, lon: -81.3081 },
  { iata: "JFK", ciudad: "Nueva York", pais: "Estados Unidos", aeropuerto: "John F. Kennedy", lat: 40.6413, lon: -73.7781 },
  { iata: "EWR", ciudad: "Newark", pais: "Estados Unidos", aeropuerto: "Liberty", lat: 40.6895, lon: -74.1745 },
  { iata: "LAX", ciudad: "Los Ángeles", pais: "Estados Unidos", aeropuerto: "Internacional de Los Ángeles", lat: 33.9416, lon: -118.4085 },
  { iata: "IAH", ciudad: "Houston", pais: "Estados Unidos", aeropuerto: "George Bush", lat: 29.9902, lon: -95.3368 },
  { iata: "ATL", ciudad: "Atlanta", pais: "Estados Unidos", aeropuerto: "Hartsfield-Jackson", lat: 33.6407, lon: -84.4277 },
  { iata: "DFW", ciudad: "Dallas", pais: "Estados Unidos", aeropuerto: "Dallas/Fort Worth", lat: 32.8998, lon: -97.0403 },
  { iata: "ORD", ciudad: "Chicago", pais: "Estados Unidos", aeropuerto: "O'Hare", lat: 41.9742, lon: -87.9073 },
  { iata: "LAS", ciudad: "Las Vegas", pais: "Estados Unidos", aeropuerto: "Harry Reid", lat: 36.0840, lon: -115.1537 },
  { iata: "SFO", ciudad: "San Francisco", pais: "Estados Unidos", aeropuerto: "Internacional de San Francisco", lat: 37.6213, lon: -122.3790 },
  { iata: "YYZ", ciudad: "Toronto", pais: "Canadá", aeropuerto: "Pearson", lat: 43.6777, lon: -79.6248 },
  { iata: "MEX", ciudad: "Ciudad de México", pais: "México", aeropuerto: "Benito Juárez", lat: 19.4361, lon: -99.0719 },
  { iata: "CUN", ciudad: "Cancún", pais: "México", aeropuerto: "Internacional de Cancún", lat: 21.0365, lon: -86.8771 },
  { iata: "PTY", ciudad: "Ciudad de Panamá", pais: "Panamá", aeropuerto: "Tocumen", lat: 9.0714, lon: -79.3835 },
  { iata: "SJO", ciudad: "San José", pais: "Costa Rica", aeropuerto: "Juan Santamaría", lat: 9.9939, lon: -84.2088 },
  { iata: "SAL", ciudad: "San Salvador", pais: "El Salvador", aeropuerto: "Óscar Arnulfo Romero", lat: 13.4409, lon: -89.0557 },
  { iata: "GUA", ciudad: "Ciudad de Guatemala", pais: "Guatemala", aeropuerto: "La Aurora", lat: 14.5833, lon: -90.5275 },
  { iata: "HAV", ciudad: "La Habana", pais: "Cuba", aeropuerto: "José Martí", lat: 22.9892, lon: -82.4091 },
  { iata: "PUJ", ciudad: "Punta Cana", pais: "República Dominicana", aeropuerto: "Internacional de Punta Cana", lat: 18.5674, lon: -68.3634 },
  { iata: "SDQ", ciudad: "Santo Domingo", pais: "República Dominicana", aeropuerto: "Las Américas", lat: 18.4297, lon: -69.6689 },
  { iata: "AUA", ciudad: "Aruba", pais: "Aruba", aeropuerto: "Reina Beatrix", lat: 12.5014, lon: -70.0152 },
  { iata: "CUR", ciudad: "Curazao", pais: "Curazao", aeropuerto: "Hato", lat: 12.1889, lon: -68.9598 },
  { iata: "SJU", ciudad: "San Juan", pais: "Puerto Rico", aeropuerto: "Luis Muñoz Marín", lat: 18.4394, lon: -66.0018 },
  { iata: "CCS", ciudad: "Caracas", pais: "Venezuela", aeropuerto: "Simón Bolívar (Maiquetía)", lat: 10.6031, lon: -66.9906 },
  { iata: "UIO", ciudad: "Quito", pais: "Ecuador", aeropuerto: "Mariscal Sucre", lat: -0.1292, lon: -78.3575 },
  { iata: "GYE", ciudad: "Guayaquil", pais: "Ecuador", aeropuerto: "José Joaquín de Olmedo", lat: -2.1574, lon: -79.8837 },
  { iata: "LIM", ciudad: "Lima", pais: "Perú", aeropuerto: "Jorge Chávez", lat: -12.0219, lon: -77.1143 },
  { iata: "CUZ", ciudad: "Cusco", pais: "Perú", aeropuerto: "Alejandro Velasco Astete", lat: -13.5357, lon: -71.9388 },
  { iata: "SCL", ciudad: "Santiago", pais: "Chile", aeropuerto: "Arturo Merino Benítez", lat: -33.3930, lon: -70.7858 },
  { iata: "EZE", ciudad: "Buenos Aires", pais: "Argentina", aeropuerto: "Ezeiza", lat: -34.8222, lon: -58.5358 },
  { iata: "AEP", ciudad: "Buenos Aires", pais: "Argentina", aeropuerto: "Aeroparque Jorge Newbery", lat: -34.5592, lon: -58.4156 },
  { iata: "GRU", ciudad: "São Paulo", pais: "Brasil", aeropuerto: "Guarulhos", lat: -23.4356, lon: -46.4731 },
  { iata: "GIG", ciudad: "Río de Janeiro", pais: "Brasil", aeropuerto: "Galeão", lat: -22.8090, lon: -43.2506 },
  { iata: "MVD", ciudad: "Montevideo", pais: "Uruguay", aeropuerto: "Carrasco", lat: -34.8384, lon: -56.0308 },
  { iata: "VVI", ciudad: "Santa Cruz", pais: "Bolivia", aeropuerto: "Viru Viru", lat: -17.6448, lon: -63.1354 },
  { iata: "LPB", ciudad: "La Paz", pais: "Bolivia", aeropuerto: "El Alto", lat: -16.5133, lon: -68.1923 },
  { iata: "ASU", ciudad: "Asunción", pais: "Paraguay", aeropuerto: "Silvio Pettirossi", lat: -25.2400, lon: -57.5191 },
  { iata: "MAD", ciudad: "Madrid", pais: "España", aeropuerto: "Adolfo Suárez Madrid-Barajas", lat: 40.4983, lon: -3.5676 },
  { iata: "BCN", ciudad: "Barcelona", pais: "España", aeropuerto: "El Prat", lat: 41.2974, lon: 2.0833 },
  { iata: "LIS", ciudad: "Lisboa", pais: "Portugal", aeropuerto: "Humberto Delgado", lat: 38.7742, lon: -9.1342 },
  { iata: "CDG", ciudad: "París", pais: "Francia", aeropuerto: "Charles de Gaulle", lat: 49.0097, lon: 2.5479 },
  { iata: "FCO", ciudad: "Roma", pais: "Italia", aeropuerto: "Fiumicino", lat: 41.8003, lon: 12.2389 },
  { iata: "MXP", ciudad: "Milán", pais: "Italia", aeropuerto: "Malpensa", lat: 45.6306, lon: 8.7281 },
  { iata: "LHR", ciudad: "Londres", pais: "Reino Unido", aeropuerto: "Heathrow", lat: 51.4700, lon: -0.4543 },
  { iata: "AMS", ciudad: "Ámsterdam", pais: "Países Bajos", aeropuerto: "Schiphol", lat: 52.3105, lon: 4.7683 },
  { iata: "FRA", ciudad: "Fráncfort", pais: "Alemania", aeropuerto: "Fráncfort del Meno", lat: 50.0379, lon: 8.5622 },
  { iata: "MUC", ciudad: "Múnich", pais: "Alemania", aeropuerto: "Franz Josef Strauss", lat: 48.3537, lon: 11.7750 },
  { iata: "ZRH", ciudad: "Zúrich", pais: "Suiza", aeropuerto: "Zúrich", lat: 47.4582, lon: 8.5555 },
  { iata: "IST", ciudad: "Estambul", pais: "Turquía", aeropuerto: "Estambul", lat: 41.2753, lon: 28.7519 },
  { iata: "DXB", ciudad: "Dubái", pais: "Emiratos Árabes Unidos", aeropuerto: "Internacional de Dubái", lat: 25.2532, lon: 55.3657 },
  { iata: "DOH", ciudad: "Doha", pais: "Catar", aeropuerto: "Hamad", lat: 25.2731, lon: 51.6081 },
  { iata: "NRT", ciudad: "Tokio", pais: "Japón", aeropuerto: "Narita", lat: 35.7720, lon: 140.3929 },
  { iata: "ICN", ciudad: "Seúl", pais: "Corea del Sur", aeropuerto: "Incheon", lat: 37.4602, lon: 126.4407 },
  { iata: "PEK", ciudad: "Pekín", pais: "China", aeropuerto: "Capital", lat: 40.0799, lon: 116.6031 },
  { iata: "SYD", ciudad: "Sídney", pais: "Australia", aeropuerto: "Kingsford Smith", lat: -33.9399, lon: 151.1753 },
  { iata: "JNB", ciudad: "Johannesburgo", pais: "Sudáfrica", aeropuerto: "O. R. Tambo", lat: -26.1367, lon: 28.2411 },
  { iata: "CAI", ciudad: "El Cairo", pais: "Egipto", aeropuerto: "Internacional de El Cairo", lat: 30.1219, lon: 31.4056 },
];

/** Otros nombres con que la gente escribe una ciudad → código IATA. */
const ALIAS: Record<string, string> = {
  "New York": "JFK",
  "Nueva York": "JFK",
  "Los Angeles": "LAX",
  "Mexico": "MEX",
  "Ciudad de Mexico": "MEX",
  "CDMX": "MEX",
  "Panama": "PTY",
  "Panamá": "PTY",
  "Oranjestad": "AUA",
  "Willemstad": "CUR",
  "Rionegro": "MDE",
  "Sao Paulo": "GRU",
  "Rio de Janeiro": "GIG",
  "Paris": "CDG",
  "London": "LHR",
  "Amsterdam": "AMS",
  "Frankfurt": "FRA",
  "Munich": "MUC",
  "Zurich": "ZRH",
  "Istanbul": "IST",
  "Dubai": "DXB",
  "Tokyo": "NRT",
  "Seoul": "ICN",
  "Sydney": "SYD",
  "Cairo": "CAI",
  "Lisbon": "LIS",
  "Rome": "FCO",
  "Milan": "MXP",
  "Santa Cruz de la Sierra": "VVI",
  "Guatemala": "GUA",
  "San Jose": "SJO",
  "Habana": "HAV",
  "Havana": "HAV",
  "Isla de San Andrés": "ADZ",
  "Isla de Providencia": "PVA",
  "Eje Cafetero": "PEI",
};

/** Minúsculas, sin tildes ni signos: "Bogotá D.C." → "bogota d c". */
export function normalizarLugar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const POR_IATA = new Map(AEROPUERTOS.map((a) => [a.iata, a]));
const POR_NOMBRE = new Map<string, Aeropuerto>();
for (const a of AEROPUERTOS) if (!POR_NOMBRE.has(normalizarLugar(a.ciudad))) POR_NOMBRE.set(normalizarLugar(a.ciudad), a);
for (const [nombre, iata] of Object.entries(ALIAS)) {
  const a = POR_IATA.get(iata);
  if (a) POR_NOMBRE.set(normalizarLugar(nombre), a);
}

/** Busca un aeropuerto por código IATA o por nombre de ciudad (con o sin tildes). */
export function buscarAeropuerto(texto?: string | null, iata?: string | null): Aeropuerto | null {
  if (iata && POR_IATA.has(iata.toUpperCase())) return POR_IATA.get(iata.toUpperCase())!;
  if (!texto) return null;
  const t = texto.trim();
  if (/^[A-Za-z]{3}$/.test(t) && POR_IATA.has(t.toUpperCase())) return POR_IATA.get(t.toUpperCase())!;
  const n = normalizarLugar(t);
  return POR_NOMBRE.get(n) ?? POR_NOMBRE.get(n.replace(/^(isla de |ciudad de )/, "")) ?? null;
}

/** Nombres alternativos de un aeropuerto (para que "new york" encuentre JFK). */
export function aliasDe(iata?: string | null): string[] {
  if (!iata) return [];
  return Object.entries(ALIAS)
    .filter(([, v]) => v === iata)
    .map(([k]) => k);
}

/** Distancia en línea recta, en km (fórmula del haversine). */
export function distanciaKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
