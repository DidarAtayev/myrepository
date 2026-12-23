// Small lookup tables for numeric codes that show up in card and payment messages.
// Keys are zero-padded three-digit strings.

/** ISO 4217 numeric currency code -> [alpha code, minor-unit exponent]. */
export const CURRENCIES = {
  '008': ['ALL', 2], '012': ['DZD', 2], '032': ['ARS', 2], '036': ['AUD', 2], '048': ['BHD', 3],
  '050': ['BDT', 2], '051': ['AMD', 2], '124': ['CAD', 2], '144': ['LKR', 2], '152': ['CLP', 0],
  '156': ['CNY', 2], '170': ['COP', 2], '203': ['CZK', 2], '208': ['DKK', 2], '344': ['HKD', 2],
  '348': ['HUF', 2], '352': ['ISK', 0], '356': ['INR', 2], '360': ['IDR', 2], '376': ['ILS', 2],
  '392': ['JPY', 0], '398': ['KZT', 2], '400': ['JOD', 3], '404': ['KES', 2], '410': ['KRW', 0],
  '414': ['KWD', 3], '417': ['KGS', 2], '422': ['LBP', 2], '458': ['MYR', 2], '484': ['MXN', 2],
  '496': ['MNT', 2], '498': ['MDL', 2], '504': ['MAD', 2], '512': ['OMR', 3], '524': ['NPR', 2],
  '554': ['NZD', 2], '566': ['NGN', 2], '578': ['NOK', 2], '586': ['PKR', 2], '604': ['PEN', 2],
  '608': ['PHP', 2], '634': ['QAR', 2], '643': ['RUB', 2], '682': ['SAR', 2], '702': ['SGD', 2],
  '704': ['VND', 0], '710': ['ZAR', 2], '752': ['SEK', 2], '756': ['CHF', 2], '764': ['THB', 2],
  '784': ['AED', 2], '788': ['TND', 3], '800': ['UGX', 0], '807': ['MKD', 2], '818': ['EGP', 2],
  '826': ['GBP', 2], '834': ['TZS', 2], '840': ['USD', 2], '860': ['UZS', 2], '901': ['TWD', 2],
  '933': ['BYN', 2], '934': ['TMT', 2], '936': ['GHS', 2], '941': ['RSD', 2], '944': ['AZN', 2],
  '946': ['RON', 2], '949': ['TRY', 2], '972': ['TJS', 2], '975': ['BGN', 2], '977': ['BAM', 2],
  '978': ['EUR', 2], '980': ['UAH', 2], '981': ['GEL', 2], '985': ['PLN', 2], '986': ['BRL', 2],
};

/** ISO 3166-1 numeric country code -> country name. */
export const COUNTRIES = {
  '031': 'Azerbaijan', '032': 'Argentina', '036': 'Australia', '040': 'Austria', '048': 'Bahrain',
  '050': 'Bangladesh', '051': 'Armenia', '056': 'Belgium', '076': 'Brazil', '100': 'Bulgaria',
  '112': 'Belarus', '124': 'Canada', '156': 'China', '191': 'Croatia', '196': 'Cyprus',
  '203': 'Czechia', '208': 'Denmark', '233': 'Estonia', '246': 'Finland', '250': 'France',
  '268': 'Georgia', '276': 'Germany', '300': 'Greece', '344': 'Hong Kong', '348': 'Hungary',
  '352': 'Iceland', '356': 'India', '360': 'Indonesia', '372': 'Ireland', '376': 'Israel',
  '380': 'Italy', '392': 'Japan', '398': 'Kazakhstan', '404': 'Kenya', '410': 'South Korea',
  '414': 'Kuwait', '417': 'Kyrgyzstan', '428': 'Latvia', '440': 'Lithuania', '442': 'Luxembourg',
  '458': 'Malaysia', '470': 'Malta', '484': 'Mexico', '498': 'Moldova', '512': 'Oman',
  '528': 'Netherlands', '554': 'New Zealand', '566': 'Nigeria', '578': 'Norway', '586': 'Pakistan',
  '608': 'Philippines', '616': 'Poland', '620': 'Portugal', '634': 'Qatar', '642': 'Romania',
  '643': 'Russia', '682': 'Saudi Arabia', '688': 'Serbia', '702': 'Singapore', '703': 'Slovakia',
  '704': 'Vietnam', '705': 'Slovenia', '710': 'South Africa', '724': 'Spain', '752': 'Sweden',
  '756': 'Switzerland', '762': 'Tajikistan', '764': 'Thailand', '784': 'United Arab Emirates',
  '792': 'Türkiye', '795': 'Turkmenistan', '804': 'Ukraine', '818': 'Egypt',
  '826': 'United Kingdom', '840': 'United States', '860': 'Uzbekistan',
};

export function currencyName(numeric) {
  const key = String(numeric).padStart(3, '0').slice(-3);
  return CURRENCIES[key] ? CURRENCIES[key][0] : null;
}

export function countryName(numeric) {
  const key = String(numeric).padStart(3, '0').slice(-3);
  return COUNTRIES[key] ?? null;
}
