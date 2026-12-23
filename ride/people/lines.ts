/** What you catch in passing. All made up; nobody real said any of it. */
import type { Season } from "@/lib/ride/store";
import type { Why } from "./still";

export interface Line { t: string; season?: Season; /** hours, may run past midnight */ from?: number; to?: number; why?: Why }
const L = (t: string, o: Omit<Line, "t"> = {}): Line => ({ t, ...o });
export const LINES: Line[] = [
  L("Attends, j'ai oublié mon lunch sur le comptoir."), L("No, no, take the green line, then you walk. Trust me."), L("Il a dit cinq minutes. Ça fait une demi-heure."), L("Je te jure, le chat a appris à ouvrir le frigo."),
  L("She moved to Verdun and now she won't stop talking about the beach."), L("Mon proprio veut repeindre l'escalier. Encore en gris."), L("So I said bonjour, she said hi, and we both got stuck."), L("T'as-tu vu mes clés? Non, les autres clés."),
  L("On soupe chez ta mère dimanche, oublie pas."), L("I carried the couch up three flights. Outside stairs. Spiral."), L("C'est pas un détour, c'est un raccourci plus long."), L("Le café est bon, mais les chaises, mon dos…"),
  L("Honestly, the potholes have more personality than my roommate."), L("Regarde le vélo! Bonjour le vélo!"), L("They fixed the street. Then they opened it again."), L("Ma grand-mère fait la même recette, mais elle met du sirop d'érable partout."),
  L("Ok mais qui va garder le chien?"), L("I only came out for milk."), L("Je suis rendue au coin. Non, l'autre coin."), L("He practises the accordion. At seven. In the morning."),
  L("On devrait faire ça plus souvent, marcher pour rien."), L("My French teacher says I swear beautifully."), L("Faut que je te raconte ce qui est arrivé au dépanneur."), L("The orange cone's been there so long it gets mail."),
  L("Tu prends à droite après le gros mural, tu peux pas le manquer."), L("We could have biked. I'm just saying, we could have biked."), L("Il parle à ses plantes. En anglais, parce qu'elles viennent de Toronto."), L("J'ai trouvé une chaise parfaite dans la ruelle. Gratuite!"),
  L("Is it pronounced like it's spelled? Nothing here is pronounced like it's spelled."), L("Deux ans que je passe ici, pis j'avais jamais vu cette porte-là."), L("Ça sent le pain. On arrête?"), L("Tell him the third floor. No, there's no elevator. Tell him that last."),
  L("Moi, je dis que le chat du voisin nous juge."), L("I've lived here nine years and I still get north wrong."), L("Bonne fête! Ah non? C'est demain?"), L("On se rappelle? Oui, oui, on se rappelle."),
  L("Le meilleur banc de la rue, c'est celui-là.", { why: "bench" }), L("I come here to read and then I just look at people.", { why: "bench" }), L("Partage tes frites, voyons.", { why: "terrace" }), L("One more coffee and I'll be able to hear colours.", { why: "terrace" }),
  L("L'addition, c'est pour moi. Bon, d'accord, moitié-moitié.", { why: "terrace" }), L("You sit in the sun, I'll take the wobbly side.", { why: "terrace" }), L("On reste-tu pour un autre?", { why: "terrace", from: 16, to: 25 }), L("Sésame ou pavot? Choisis bien, c'est important.", { why: "queue" }),
  L("Get a dozen. We'll eat six on the way, like always.", { why: "queue" }), L("Ils sortent du four, je les vois!", { why: "queue" }), L("My uncle says the other place. We don't talk to my uncle.", { why: "queue" }), L("Chauds, chauds, chauds…", { why: "queue" }),
  L("Vite, je commence à neuf heures.", { from: 7, to: 9 }), L("I'm not awake. I'm just vertical.", { from: 6, to: 10 }), L("Bon matin! Ben oui, déjà.", { from: 6, to: 10 }), L("Enfin fini. On va prendre l'air.", { from: 16, to: 19 }),
  L("Dépêche, la cuisine ferme à dix heures.", { from: 20, to: 22 }), L("Qui a encore faim? Tout le monde a encore faim.", { from: 21, to: 27 }), L("Shh, people are sleeping. Ok, one person is sleeping.", { from: 22, to: 29 }), L("On marche jusqu'au pont pis on revient?", { from: 18, to: 26 }),
  L("Look up. No, higher. You can see the cross from here.", { from: 19, to: 28 }), L("C'est l'heure où les ratons laveurs prennent le relais.", { from: 22, to: 28 }),
  L("T'entends? Quelqu'un joue du piano, fenêtre ouverte.", { season: "summer" }), L("It's too hot to argue. Let's argue tomorrow.", { season: "summer" }), L("Dernière boule de crème glacée, je te la laisse. Presque.", { season: "summer" }), L("On dort sur le balcon à soir.", { season: "summer" }), L("Everybody I know is on a rooftop right now.", { season: "summer", from: 17, to: 26 }),
  L("Regarde les couleurs. Ça dure une semaine, profites-en.", { season: "autumn" }), L("I raked for an hour. The tree watched me, then dropped the rest.", { season: "autumn" }), L("C'est-tu trop tôt pour sortir la tuque? Non, hein?", { season: "autumn" }), L("Écoute ça, quand tu marches dedans. Crounch, crounch.", { season: "autumn" }), L("Soup weather. Finally.", { season: "autumn" }),
  L("Y fait frette, mais y fait beau.", { season: "winter" }), L("My eyelashes froze. Kind of pretty, actually.", { season: "winter" }), L("T'as déneigé la bonne auto, au moins?", { season: "winter" }), L("Minus twenty, and he's out here on a bike. Bravo!", { season: "winter" }), L("Attention, c'est glacé juste là.", { season: "winter" }), L("On va patiner après?", { season: "winter" }),
];
/** may this be heard here and now? */
export function fits(l: Line, minute: number, season: Season, why: Why | null): boolean {
  if (l.season && l.season !== season) return false;
  if (l.why && l.why !== why) return false;
  if (l.from === undefined) return true;
  const h = minute / 60;
  return (h >= l.from && h < l.to!) || (h + 24 >= l.from && h + 24 < l.to!);
}
