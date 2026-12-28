export const CATEGORIES = ['CITY', 'SEDAN', 'SUV', 'VAN', 'LUXURY'] as const;
export type Category = (typeof CATEGORIES)[number];

/** The cars Moroccan agencies rent most. First match wins, so luxury comes before the body shape. */
const MODELS: [Category, RegExp][] = [
  [
    'LUXURY',
    /lamborghini|ferrari|porsche|bentley|maserati|aston|rolls|mclaren|\b(amg|gt ?r?|r8|velar|vogue|rover sport|mustang|camaro|corvette|s[- ]?class|classe s|7 series|serie 7|a8|x6|x7|gle|gls|g[- ]?class|classe g)\b/,
  ],
  [
    'VAN',
    /\b(spacetourer|traveller|expert|jumpy|berlingo|rifter|partner|kangoo|trafic|master|transporter|caravelle|multivan|vito|viano|classe v|v[- ]?class|dokker|lodgy|jogger|h1|staria|h350|sprinter|transit|tourneo|doblo|combo|proace|caddy|touran|sharan|7 places)\b/,
  ],
  [
    'SUV',
    /\b(duster|sandero stepway|stepway|bigster|captur|kadjar|austral|arkana|koleos|2008|3008|5008|c3 aircross|c4 cactus|c5 aircross|tucson|kona|creta|santa ?fe|venue|sportage|sorento|seltos|stonic|niro|tiguan|t[- ]?roc|t[- ]?cross|taigo|touareg|qashqai|juke|x[- ]?trail|kuga|puma|ecosport|expedition|explorer|edge|bronco|rav ?4|c[- ]?hr|yaris cross|corolla cross|land cruiser|prado|q2|q3|q5|q7|q8|x1|x2|x3|x4|x5|gla|glb|glc|evoque|discovery|defender|range rover|compass|renegade|wrangler|cherokee|cx-?[0-9]+|hr-?v|cr-?v|formentor|ateca|arona|karoq|kodiaq|kamiq|omoda|jaecoo|tiggo|zs|hs)\b/,
  ],
  [
    'CITY',
    /\b(clio|twingo|zoe|208|108|206|207|c1|c3|500|panda|picanto|rio|i10|i20|sandero|polo|up|fabia|ibiza|micra|fiesta|ka|yaris|aygo|corsa|adam|mini|swift|spring|a1|golf|megane|308|c4|ceed|i30|focus|a3|serie 1|1 series|classe a|a[- ]?class|leon|auris|astra|punto|tipo hatch|mg ?3|mg ?4)\b/,
  ],
  [
    'SEDAN',
    /\b(logan|symbol|accent|elantra|corolla|camry|civic|accord|passat|jetta|arteon|301|408|508|c[- ]?elysee|c5|talisman|fluence|cerato|k5|octavia|superb|a4|a5|a6|serie 3|3 series|serie 5|5 series|320|520|c[- ]?class|classe c|e[- ]?class|classe e|cla|tipo|insignia|mondeo|toledo)\b/,
  ],
];

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** The kind of car: what the agency chose, or our best guess from the model. */
export function categoryOf(car: { brand: string; model: string; category?: string | null }): Category {
  if (car.category && (CATEGORIES as readonly string[]).includes(car.category)) return car.category as Category;
  const name = plain(`${car.brand} ${car.model}`);
  return MODELS.find(([, rule]) => rule.test(name))?.[0] ?? 'SEDAN';
}
