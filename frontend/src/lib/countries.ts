/** Two letters are saved ("FR"); people read "France". */
const FIRST = ['MA', 'FR', 'ES', 'BE', 'NL', 'DE', 'IT', 'GB', 'US', 'CA', 'CH', 'PT', 'DZ', 'TN', 'MR', 'SN', 'CI', 'EG', 'SA', 'AE', 'QA', 'KW', 'TR'];
const REST =
  'AD AF AG AL AM AO AR AT AU AZ BA BB BD BF BG BH BI BJ BN BO BR BS BT BW BY BZ CD CF CG CL CM CN CO CR CU CV CY CZ DJ DK DM DO EC EE ER ET FI FJ FM GA GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IN IQ IR IS JM JO JP KE KG KH KI KM KN KP KR KZ LA LB LC LI LK LR LS LT LU LV LY MC MD ME MG MH MK ML MM MN MT MU MV MW MX MY MZ NA NE NG NI NO NP NR NZ OM PA PE PG PH PK PL PS PW PY RO RS RU RW SB SC SD SE SG SI SK SL SM SO SR SS ST SV SY SZ TD TG TH TJ TL TM TO TT TV TW TZ UA UG UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'.split(' ');

export function countryName(code: string | null | undefined, locale: string): string {
  const text = (code ?? '').trim();
  if (!/^[A-Za-z]{2}$/.test(text)) return text;
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(text.toUpperCase()) ?? text;
  } catch {
    return text;
  }
}

/** For a list to choose from: the countries that rent the most in Morocco, then all the others by name. */
export function countries(locale: string): { code: string; name: string }[] {
  const named = (codes: string[]) => codes.map((code) => ({ code, name: countryName(code, locale) }));
  return [...named(FIRST), ...named(REST).sort((a, b) => a.name.localeCompare(b.name, locale))];
}
