/** Where a ride can start. Every position lies on a street or path of the ride's network, facing a way bikes may go. */
import type { RidePlace } from "./format";

export const PLACES: RidePlace[] = [
  { key: "rachel", name: "Rue Rachel", hood: "Le Plateau", lat: 45.521846, lon: -73.578091, heading: 38, blurb: "A two-way bike track runs the length of the Plateau, from the foot of the mountain past Parc La Fontaine." },
  { key: "duluth", name: "Avenue Duluth", hood: "Le Plateau", lat: 45.520923, lon: -73.575701, heading: 33, blurb: "Narrow, paved in brick and slow on purpose; many of its restaurants let you bring your own wine." },
  { key: "square-saint-louis", name: "Square Saint-Louis", hood: "Le Plateau", lat: 45.516656, lon: -73.569643, heading: 33, blurb: "Painted Victorian rows around a fountain, on the site of a city water reservoir." },
  { key: "main", name: "Boulevard Saint-Laurent", hood: "Le Plateau", lat: 45.516439, lon: -73.578202, heading: 302, blurb: "The Main: street numbers start here, going east and west. Schwartz's has smoked meat near this corner since 1928." },
  { key: "mont-royal", name: "Avenue du Mont-Royal", hood: "Le Plateau", lat: 45.523951, lon: -73.582906, heading: 32, blurb: "The Plateau's main shopping street, given over to people on foot in recent summers." },
  { key: "saint-viateur", name: "Rue Saint-Viateur", hood: "Mile End", lat: 45.523954, lon: -73.60064, heading: 213, blurb: "St-Viateur Bagel has rolled and wood-fired bagels on this street since 1957." },
  { key: "fairmount", name: "Avenue Fairmount", hood: "Mile End", lat: 45.523124, lon: -73.595212, heading: 213, blurb: "Home of Fairmount Bagel, in business since 1919 and open around the clock." },
  { key: "bernard", name: "Avenue Bernard", hood: "Outremont", lat: 45.520395, lon: -73.60847, heading: 213, blurb: "Wide pavements, terraces and the Art Deco Théâtre Outremont, opened in 1929." },
  { key: "petite-italie", name: "Petite Italie", hood: "Petite Italie", lat: 45.532748, lon: -73.614035, heading: 303, blurb: "Espresso bars along Saint-Laurent, a short ride from the Jean-Talon Market." },
  { key: "jean-talon", name: "Marché Jean-Talon", hood: "Petite Italie", lat: 45.535497, lon: -73.616428, heading: 303, blurb: "One of the city's great public markets, open since 1933." },
  { key: "la-fontaine", name: "Parc La Fontaine", hood: "Le Plateau", lat: 45.525708, lon: -73.574362, heading: 67, blurb: "The Rachel track follows the park's north edge; two linked ponds lie below." },
  { key: "olmsted", name: "Chemin Olmsted", hood: "Mont-Royal", lat: 45.51476, lon: -73.586067, heading: 291, blurb: "Frederick Law Olmsted laid out the park, opened in 1876; this easy grade winds all the way up the mountain." },
  { key: "belvedere", name: "Belvédère Kondiaronk", hood: "Mont-Royal", lat: 45.504235, lon: -73.587331, heading: 58, blurb: "The mountain's great lookout, beside the 1932 chalet, with downtown at your feet." },
  { key: "place-darmes", name: "Place d'Armes", hood: "Vieux-Montréal", lat: 45.504919, lon: -73.55665, heading: 31, blurb: "Notre-Dame Basilica, opened in 1829, faces the square and the city's early bank buildings." },
  { key: "saint-paul", name: "Rue Saint-Paul", hood: "Vieux-Montréal", lat: 45.509624, lon: -73.551527, heading: 198, blurb: "One of the oldest streets in the city, laid out in the 1670s; the silver dome is the Bonsecours Market." },
  { key: "maisonneuve", name: "Boulevard De Maisonneuve", hood: "Centre-ville", lat: 45.500917, lon: -73.574559, heading: 36, blurb: "Downtown's two-way bike track, named for the cycling activist Claire Morissette." },
  { key: "place-des-arts", name: "Place des Arts", hood: "Quartier des spectacles", lat: 45.507294, lon: -73.566051, heading: 32, blurb: "Concert halls, festival squares and Complexe Desjardins, on rue Sainte-Catherine." },
  { key: "village", name: "Le Village", hood: "Le Village", lat: 45.520078, lon: -73.554665, heading: 33, blurb: "The heart of Montréal's LGBTQ+ life since the early 1980s, along Sainte-Catherine." },
  { key: "canal", name: "Canal de Lachine", hood: "Pointe-Saint-Charles", lat: 45.490022, lon: -73.55863, heading: 234, blurb: "The canal opened in 1825 to get boats past the Lachine Rapids; its towpath is now a bike path." },
];
