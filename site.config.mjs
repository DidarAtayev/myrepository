// Site-wide settings and the tool registry. Everything a page needs besides its body
// (which lives in src/pages/<slug>.html) is declared here.

export const site = {
  // The name follows the domain, payfiletools.com.
  name: 'Pay File Tools',
  tagline: 'Read, check and convert payment messages and bank files in your browser',
  // The heading of the home page, one line of it per entry, and the line under it.
  headline: ['Convert bank statements.', 'Decode payment messages.'],
  promise: 'Free. No account. No file uploads.',
  description:
    'Free browser-based tools for payment messages and bank files: SWIFT MT parser, MT940 and camt.053 to CSV converters, ISO 20022 XML viewer, IBAN validator, EMV TLV decoder and ISO 8583 parser. Nothing is uploaded.',
  // Absolute site address without a trailing slash; canonical links and the sitemap use it.
  // SITE_URL overrides it, for a copy of the site served somewhere else.
  url: (process.env.SITE_URL ?? 'https://payfiletools.com').replace(/\/+$/, ''),
  lang: 'en',
  // Where visitors write to. The mailbox has to exist before a page with this address is published.
  contact: 'hello@payfiletools.com',
  // The year the site opened, for the copyright line.
  since: 2026,
};

// The site mark: a letter P cut like a sheet with a folded corner, with statement lines in it.
// `full` is drawn on a 64 by 64 grid, for the page header, the large icons and the link picture.
// `small` is drawn on a 32 by 32 grid with plainer lines, for the icon in a browser tab; the file
// src/assets/icon.svg holds the same outline. After a change, run `node scripts/make-images.mjs`.
export const mark = {
  full: 'M4 4H46L60 18V34L48 46H22V56L4 62ZM14 15V21H32V15ZM37 15V21H44V15ZM14 29V35H32V29ZM37 29V35H46V29Z',
  small: 'M2 2H23L30 9V17L24 23H11V28L2 31ZM7 7V10H22V7ZM7 14V17H22V14Z',
  blue: '#1a3fd0',
  blueOnDark: '#9db0ff',
};

export const groups = [
  {
    id: 'statements',
    title: 'Bank statements',
    intro: 'Turn statement files from your bank into a spreadsheet.',
  },
  {
    id: 'messages',
    title: 'Payment messages and accounts',
    intro: 'Read SWIFT and ISO 20022 messages without counting fields by hand.',
  },
  {
    id: 'cards',
    title: 'Card payments',
    intro: 'Decode what terminals, switches and issuers send each other.',
  },
];

export const tools = [
  {
    slug: 'mt940-to-csv',
    group: 'statements',
    name: 'MT940 to CSV converter',
    title: 'MT940 to CSV / Excel converter – free, runs in your browser',
    h1: 'MT940 to CSV converter',
    lead: 'Turn an MT940 bank statement into a table you can open in Excel, with a check that the balances add up.',
    description:
      'Convert MT940, MT942 and MT950 bank statements to CSV for Excel. Works in the browser: the statement never leaves your computer. Checks that the statement balances.',
    blurb: 'MT940, MT942 and MT950 statements to a spreadsheet, with a balance check.',
    // Columns of the list of tools on the home page.
    reads: 'MT940 · MT942 · MT950',
    gives: 'A spreadsheet, with a balance check',
    faqs: [
      [
        'Is my bank statement uploaded anywhere?',
        'No. The conversion is done by JavaScript running in your browser. The page makes no network requests with your data, and it keeps working if you disconnect from the internet after it has loaded.',
      ],
      [
        'Excel shows everything in one column. What do I do?',
        'Choose “Semicolon” as the separator and “Comma” as the decimal mark before downloading. That is the format Excel expects in most European regional settings. With English (US or UK) settings, keep comma and dot.',
      ],
      [
        'What does the balance check do?',
        'It adds every statement line to the opening balance (field 60F) and compares the result with the closing balance (field 62F). If they differ, a line is missing or could not be read. The converter then shows what the closing balance should be, what the statement says and the difference, instead of producing a quietly incomplete file. When the check cannot be done, for example because a balance is missing or the two balances are in different currencies, the page says “Balance check not done” and gives the reason.',
      ],
      [
        'What happens when a file is damaged or not written to the standard?',
        'The converter does not guess. A statement line it cannot read is quoted above the result and left out, and the download button then says that the CSV is incomplete. A date that does not exist, such as 30 February, is copied as the file has it, with a warning. Balances in two different currencies are never compared.',
      ],
      [
        'The letters in my statement come out wrong. What do I do?',
        'Open the file with “Open file…”, or drop it on the box. The line under the box says how the file was read. A file that is not UTF-8 and does not name its encoding is shown as Windows-1252, and the line says that this is an assumption. Choose the encoding the file was saved in, for example Windows-1251 or CP866 for Cyrillic text, and the same file is read again. The CSV is always written as UTF-8.',
      ],
      [
        'Can I convert a file with several statements?',
        'Yes. Banks often put one statement per day or per account in the same file. All of them are converted, and the account and statement number are repeated on every row so you can filter. Statements that follow each other with nothing in between are kept apart too: each one starts at its own :20: line. A file that mixes statements with and without SWIFT headers is read in full. When the same statement is in the file twice, or the pages of one statement do not meet, the page says so.',
      ],
    ],
  },
  {
    slug: 'camt053-to-csv',
    group: 'statements',
    name: 'camt.053 to CSV converter',
    title: 'camt.053 to CSV / Excel converter – free, runs in your browser',
    h1: 'camt.053 to CSV converter',
    lead: 'Turn an ISO 20022 account statement (camt.053, camt.052 or camt.054 XML) into a table for Excel, with a check that the balances add up.',
    description:
      'Convert camt.053, camt.052 and camt.054 XML bank statements to CSV for Excel. Counterparty, IBAN, references and remittance text in separate columns. Nothing is uploaded.',
    blurb: 'ISO 20022 XML statements (camt.052, camt.053, camt.054) to a spreadsheet.',
    // Columns of the list of tools on the home page.
    reads: 'camt.052 · 053 · 054',
    gives: 'A spreadsheet from ISO 20022 XML',
    faqs: [
      [
        'Does the converter check the balances?',
        'Yes, when the statement has one opening booked balance (OPBD) and one closing booked balance (CLBD) in the same currency. The booked entries are added to the opening balance and the result is compared with the closing balance; pending entries are left out. If the figures differ, the converter shows the difference. An entry that gives no status, or a status of the bank’s own, could be booked or not, so the check is then not done and the page names the entry. Intraday reports (camt.052) and notifications (camt.054) usually have no such pair of balances, and then nothing is checked.',
      ],
      [
        'Which camt versions are supported?',
        'camt.052, camt.053 and camt.054 from version .001.02 on, including .001.08, which most banks send today. The converter reads elements by name, so it copes with the differences between versions, such as the party being wrapped in a Pty element in newer ones.',
      ],
      [
        'Is the XML file uploaded?',
        'No. The file is parsed by JavaScript in your browser and the page sends your data nowhere.',
      ],
      [
        'How are batch entries handled?',
        'When one booked entry covers several transactions, and their amounts are in the same currency and add up to the booked amount, you get one row per transaction. Otherwise the entry is exported as a single row with the booked amount, and the converter says why.',
      ],
      [
        'What happens when a file is damaged or not written to the standard?',
        'The converter does not guess. An entry without an amount, or without the mark that says whether the money came in or went out (CdtDbtInd), is named above the result and left out, and the download button then says that the CSV is incomplete. A date that does not exist, such as 30 February, is copied as the file has it, with a warning. An entry without a currency gets none in the CSV; the currency of the account is not put in its place. Balances in two different currencies are never compared.',
      ],
      [
        'What is the difference between camt.052, camt.053 and camt.054?',
        'camt.053 is the end-of-day statement with booked entries and balances. camt.052 is an intraday report and may contain pending entries. camt.054 notifies single debits and credits and has no balances.',
      ],
    ],
  },
  {
    slug: 'swift-mt-parser',
    group: 'messages',
    name: 'SWIFT MT parser',
    title: 'SWIFT MT message parser online – MT103, MT202, MT940 explained field by field',
    h1: 'SWIFT MT message parser',
    lead: 'Paste a SWIFT FIN message and get every block and field named and broken down. Works for MT103, MT202, MT9xx and other text-block messages.',
    description:
      'Free online SWIFT MT parser. Paste an MT103, MT202, MT940 or other FIN message and see headers, field names, dates, currencies and amounts decoded. Runs in your browser.',
    blurb: 'MT103, MT202, MT9xx: headers, field names, amounts and parties decoded.',
    // Columns of the list of tools on the home page.
    reads: 'MT103 · MT202 · MT9xx',
    gives: 'Field names, amounts and parties',
    faqs: [
      [
        'Do I need the full message with headers?',
        'No. You can paste the complete message with blocks {1:} to {5:}, or only the field lines that start with a tag such as :20:. Without headers the parser recognises MT103 and statement messages from their fields.',
      ],
      [
        'Does the parser validate the message against the SWIFT standard?',
        'No. It reads and explains the message; it does not apply network validation rules, so a message that parses here can still be rejected by SWIFT. Use it to understand a message, not to certify one.',
      ],
      [
        'What do OUR, SHA and BEN in field 71A mean?',
        'They say who pays the transfer charges. OUR: the ordering customer pays all charges. SHA: each side pays its own bank. BEN: the beneficiary pays all charges, which are deducted from the amount.',
      ],
    ],
  },
  {
    slug: 'iso20022-xml-viewer',
    group: 'messages',
    name: 'ISO 20022 XML viewer',
    title: 'ISO 20022 XML viewer – read pacs.008, pain.001 and camt messages',
    h1: 'ISO 20022 XML viewer',
    lead: 'Paste a pacs, pain or camt message and read it as a tree with full element names instead of abbreviations, plus a summary of each payment.',
    description:
      'Free online ISO 20022 viewer. Paste pacs.008, pacs.009, pain.001 or camt XML and see full element names, a readable tree and the key facts of each payment. Runs in your browser.',
    blurb: 'pacs.008, pain.001, camt: a readable tree with full element names.',
    // Columns of the list of tools on the home page.
    reads: 'pacs.008 · pain.001 · camt',
    gives: 'A readable tree with full element names',
    faqs: [
      [
        'Which messages can I open?',
        'Any well-formed ISO 20022 XML message. Payment and statement messages (pacs, pain, camt) get full element names and a summary; for other business areas the tree is still shown, with names where they are known.',
      ],
      [
        'Does the viewer validate against the XSD schema?',
        'No. It checks that the XML is well formed and reports the line of the first error, but it does not validate against the message schema or market-practice rules such as CBPR+.',
      ],
      [
        'What is the difference between pacs.008 and pain.001?',
        'pain.001 is sent by a customer to its bank to initiate a payment. pacs.008 is the interbank message that carries the same customer payment from bank to bank, and replaces the MT103.',
      ],
    ],
  },
  {
    slug: 'iban-validator',
    group: 'messages',
    name: 'IBAN validator',
    title: 'IBAN validator – check one IBAN or a whole list',
    h1: 'IBAN validator',
    lead: 'Check the length, structure and check digits of an IBAN. Paste one IBAN or a list with one per line.',
    description:
      'Free IBAN validator for all countries in the IBAN registry. Checks country format, length and mod-97 check digits, for one IBAN or a list. Runs in your browser, nothing is sent.',
    blurb: 'Length, country structure and check digits, for one IBAN or a list.',
    // Columns of the list of tools on the home page.
    reads: 'one IBAN or a list',
    gives: 'Length, structure and check digits',
    faqs: [
      [
        'Does a valid IBAN mean the account exists?',
        'No. Validation proves that the number is well formed: the country uses IBANs, the length and layout are right and the check digits match. Only the bank can confirm that the account exists and who owns it.',
      ],
      [
        'How are the check digits calculated?',
        'The first four characters are moved to the end, letters are replaced by numbers (A = 10 … Z = 35), and the resulting number must leave a remainder of 1 when divided by 97. This catches every single mistyped character and almost all swapped pairs.',
      ],
      [
        'Why is my IBAN reported as an unknown country?',
        'Not every country uses IBANs. The United States, Canada, Australia and most of Asia identify accounts differently, so there is no IBAN format to check against.',
      ],
    ],
  },
  {
    slug: 'emv-tlv-decoder',
    group: 'cards',
    name: 'EMV TLV decoder',
    title: 'EMV TLV decoder online – tags, TVR, TSI, AIP and CVM results explained',
    h1: 'EMV TLV decoder',
    lead: 'Paste BER-TLV data from a chip or contactless transaction. The decoder names the tags it knows, shows the raw value of proprietary and unknown ones, and spells out the TVR, TSI, AIP, CVM results and other bit fields.',
    description:
      'Free online EMV TLV decoder. Paste hex from field 55 or a card response and see tag names, nested templates and bit-by-bit decoding of TVR, TSI, AIP, CVM results and CID.',
    blurb: 'BER-TLV to named tags, with TVR, TSI, AIP and CVM results spelled out.',
    // Columns of the list of tools on the home page.
    reads: 'BER-TLV hex',
    gives: 'Named tags; TVR, TSI, AIP and CVM spelled out',
    faqs: [
      [
        'What can I paste?',
        'Hex-encoded BER-TLV data: the content of ISO 8583 field 55, a response to SELECT, READ RECORD or GENERATE AC, or a list of tags from a terminal log. Spaces, line breaks and 0x prefixes are ignored.',
      ],
      [
        'Is it safe to paste card data here?',
        'The data is decoded in your browser and is not sent anywhere. Even so, use test cards whenever you can: live card numbers belong only in systems that are in scope for PCI DSS. “Mask card data” hides the text you pasted and, in the result, masks the card number, track data, cardholder names and PIN data. The masking is partial: a data object that only an issuer or a network defines is shown as it is and can still hold sensitive data, so check the whole result before you share it.',
      ],
      [
        'Which version of EMV do the bit names follow?',
        'Version 4.4 of October 2022: Book 3 for the TVR, the TSI, the Application Interchange Profile and the CVM codes, Book 4 for the Terminal Capabilities. This includes the bits for XDA and for biometric verification that older decoders show as reserved. Contactless Kernel 2 (Book C-2, version 2.10) reads some bits of the TVR differently, and the data does not say which kind of transaction it comes from, so for those bits the decoder gives both readings. If you know where the data comes from, choose the contact chip or Kernel 2 under “Read the TVR (tag 95) as”: the decoder then gives that one reading and remarks on a value that does not fit it.',
      ],
      [
        'A tag is shown as unknown. Why?',
        'The dictionary covers the tags defined by EMV and the common contactless ones. Payment schemes and issuers define their own private tags (often starting with DF or 9F5x–9F7x) whose meaning depends on the scheme, so they are shown as raw hex.',
      ],
    ],
  },
  {
    slug: 'iso8583-parser',
    group: 'cards',
    name: 'ISO 8583 parser',
    title: 'ISO 8583 message parser online – bitmap and fields decoded',
    h1: 'ISO 8583 message parser',
    lead: 'Paste a card message as a hex dump or as text. The parser works out the encoding, decodes the bitmap and lists every field, including EMV data in field 55.',
    description:
      'Free online ISO 8583 parser. Decodes MTI, bitmap and data elements from ASCII, BCD or EBCDIC messages, explains response codes and expands EMV tags in field 55. Runs in your browser.',
    blurb: 'MTI, bitmap and data elements from ASCII, BCD or EBCDIC messages.',
    // Columns of the list of tools on the home page.
    reads: 'ASCII · BCD · EBCDIC',
    gives: 'MTI, bitmap and data elements',
    faqs: [
      [
        'My message does not parse. What should I check?',
        'ISO 8583 defines the fields but not how they are put on the wire, so every network has its own dialect. Try the other encodings, and look at what stands before the message: a two-byte length prefix, a five-byte TPDU or the start of a log line. When a whole message reads from a later place, the parser shows that place and reads from there at the press of a button; otherwise set “Header bytes to skip” yourself. The parser shows the fields it managed to read and where it stopped.',
      ],
      [
        'Which version of the standard is used?',
        'The field definitions follow ISO 8583:1987, which is what most card networks are based on. Private fields (48, 60–63, 120–127) are shown as text because their layout is defined by each network.',
      ],
      [
        'Is it safe to paste real messages?',
        'Nothing you paste leaves your browser. Still, a production message contains a full card number and possibly a PIN block, so use test traffic. “Mask card data” hides the text you pasted and, in the result, masks the card number, track data, cardholder names and the PIN block. The masking is partial: private fields (48, 60–63, 120–127) are shown as they are, except that a card number the message states elsewhere is masked there too. They can still hold sensitive data, so check the whole result before you share it.',
      ],
    ],
  },
  {
    slug: 'iso8583-compare',
    group: 'cards',
    name: 'ISO 8583 message compare',
    title: 'Compare two ISO 8583 messages online – request and response, field by field',
    h1: 'Compare two ISO 8583 messages',
    lead: 'Paste two card messages, such as a request and its response. Each is decoded, and the two are set side by side: which fields are the same, which differ, which only one of them has, and whether the fields that tie a response to its request agree.',
    description:
      'Free online ISO 8583 compare tool. Decodes a request and a response in ASCII, BCD or EBCDIC and shows, field by field and EMV tag by tag, what is the same, what differs and what only one message has. Card data is masked. Runs in your browser.',
    blurb: 'A request and its response side by side: what is the same, what differs, what is missing.',
    // Columns of the list of tools on the home page.
    reads: 'Two ISO 8583 messages',
    gives: 'Fields and EMV tags that differ',
    faqs: [
      [
        'The two messages are in different encodings. Can they be compared?',
        'Yes. Each message is read by itself, so one can be text and the other a hex dump of packed bytes. The values read from the fields are compared, not the bytes. If the detection picks the wrong layout for one message, open “How message A is read” or “How message B is read” under its box and set the encoding for that message alone.',
      ],
      [
        'Does the tool tell me whether the response is correct?',
        'No. It shows what is the same, what differs and what only one message has, and a difference is not an error by itself. For a request and its response it warns when the trace number (field 11), the retrieval reference number (field 37) or the terminal identification (field 41) differ, because the two messages may then belong to different transactions. Which fields a response must repeat is decided by each card network, and the tool does not guess it.',
      ],
      [
        'What happens when a message is cut off?',
        'The fields that were read are compared. The fields that the bitmap lists but that could not be read are marked “Not read”: they are not counted as missing or as different, and nothing is concluded about the pair. The detection of the encoding is not reliable for a message that is not whole, so set it yourself under the box of that message.',
      ],
      [
        'How is the EMV data in field 55 compared?',
        'Tag by tag. The data objects of field 55 are listed under the field, each with its value in message A and in message B. A tag that stands twice in a message is compared in the order in which it appears.',
      ],
      [
        'Is it safe to paste real messages?',
        'Nothing you paste leaves your browser, it is not put into the address of the page and it is not stored. A card message holds card data all the same, so use test data where you can. “Mask card data” is on when the page opens: it hides the text in both boxes and masks card numbers, track data, cardholder names and PIN data in the result and in the files you save. Masking is partial: private fields are shown as they are. The summary for a ticket holds no field values at all, apart from the message types and the response code.',
      ],
    ],
  },
];

// How-to pages. Each answers one question people search for and leads to a tool.
// The body of a guide lives in src/guides/<slug>.html; `tools` lists the tools it leads to,
// the main one first.
export const guides = [
  {
    slug: 'open-mt940-in-excel',
    title: 'How to open an MT940 file in Excel',
    lead: 'Excel cannot read MT940 on its own: every line lands in one column. Convert the statement to CSV first. It takes about a minute, and the file never leaves your computer.',
    description:
      'Step by step: turn an MT940 bank statement into a table Excel can open, choose the right separator and decimal mark, and fix the usual problems with columns, amounts and account numbers.',
    about: 'MT940 · Excel',
    answers: 'Why Excel shows one column, and how to get a proper table',
    tools: ['mt940-to-csv'],
    example: { tool: 'mt940-to-csv', sample: 'mt940', label: 'See a sample statement as a table' },
    published: '2026-12-23',
    updated: '2026-12-25',
  },
  {
    slug: 'open-camt053-in-excel',
    title: 'How to open a camt.053 XML file in Excel',
    lead: 'A camt.053 statement is an XML file. Excel can import XML, but what you get is a maze of nested tables. Converting the file to CSV gives you one row per transaction.',
    description:
      'Step by step: turn a camt.053 XML bank statement into a spreadsheet with one row per transaction, and learn what the columns, statuses and transaction codes mean.',
    about: 'camt.053 · Excel',
    answers: 'How to get one row per transaction out of the XML',
    tools: ['camt053-to-csv', 'iso20022-xml-viewer'],
    example: { tool: 'camt053-to-csv', sample: 'camt053', label: 'See a sample statement as a table' },
    published: '2026-12-23',
    updated: '2026-12-25',
  },
  {
    slug: 'camt053-vs-mt940',
    title: 'camt.053 vs MT940: what is the difference?',
    lead: 'Both are account statements from your bank. MT940 is the older text format, camt.053 the XML one that replaces it. The same booking is shown here in both, side by side.',
    description:
      'camt.053 and MT940 compared field by field: balances, entries, counterparty, references and transaction codes, with the same booking shown in both formats.',
    about: 'camt.053 · MT940',
    answers: 'What each format carries, and which one to ask your bank for',
    tools: ['camt053-to-csv', 'mt940-to-csv'],
    example: { tool: 'camt053-to-csv', sample: 'camt053', label: 'See a sample camt.053 as a table' },
    published: '2026-12-23',
  },
  {
    slug: 'mt940-format-explained',
    title: 'MT940 format explained, field by field',
    lead: 'An MT940 statement is a short list of tagged fields. Once you can read a balance and a statement line, you can read the whole file.',
    description:
      'The MT940 bank statement format explained: every field from :20: to :86:, how to read a balance, and the :61: statement line taken apart piece by piece.',
    about: 'MT940 · MT942 · MT950',
    answers: 'What every tag means, and how to read a :61: line',
    tools: ['mt940-to-csv', 'swift-mt-parser'],
    example: { tool: 'swift-mt-parser', sample: 'mt940', label: 'See a sample MT940 field by field' },
    published: '2026-12-23',
    updated: '2026-12-24',
  },
  {
    slug: 'mt103-fields-explained',
    title: 'MT103 fields explained',
    lead: 'The MT103 is the SWIFT message for a single customer payment, and the layout of the “SWIFT copy” a bank hands out as proof of payment. This is what each field in it says.',
    description:
      'Every field of the SWIFT MT103 explained with an example: sender’s reference, value date and amount, ordering customer, banks in the chain, beneficiary, charges (OUR, SHA, BEN) and the UETR.',
    about: 'MT103 · pacs.008',
    answers: 'Who pays whom, how much, through which banks, and who bears the charges',
    tools: ['swift-mt-parser', 'iso20022-xml-viewer'],
    example: { tool: 'swift-mt-parser', sample: 'mt103', label: 'See a sample MT103 field by field' },
    published: '2026-12-23',
    updated: '2026-12-24',
  },
  {
    slug: 'emv-tag-95-tvr',
    title: 'EMV tag 95 (TVR) explained, bit by bit',
    lead: 'The Terminal Verification Results are five bytes in which a payment terminal records the checks, choices and exceptions of a chip transaction. Decode your own value, then read what every bit means on a contact chip and in contactless Kernel 2.',
    description:
      'What EMV tag 95, the Terminal Verification Results, means: every bit of EMV 4.4 with the rule that sets it, the differences in contactless Kernel 2 version 2.10, values to try such as 0000008000 and 8000048000, how the TVR is compared with the action codes, and a decoder for your own value.',
    about: 'EMV · tag 95',
    answers: 'What every TVR bit means, and what it can and cannot tell you about a transaction',
    tools: ['emv-tlv-decoder', 'iso8583-parser'],
    example: { tool: 'emv-tlv-decoder', sample: 'auth', label: 'Decode a sample that holds tag 95' },
    script: 'guide-tvr',
    caveat: 'Card schemes, contactless kernels and processors add their own rules on top of the EMV specifications, so treat their documentation as the last word.',
    published: '2026-12-24',
  },
  {
    slug: 'iso8583-mti-explained',
    title: 'ISO 8583 MTI explained: 0100, 0110, 0200, 0420, 0800',
    lead: 'The four digits at the start of every ISO 8583 message say which edition it follows, what it is for, whether it asks or reports, and which side began the exchange. Here is how to read them one at a time.',
    description:
      'How to read an ISO 8583 message type indicator (MTI): the four digits for edition, class, function and origin, the message types you will meet such as 0100, 0110, 0200, 0420 and 0800, the difference between a request, an advice and a repeat, and example messages to open in a parser.',
    about: 'ISO 8583 · MTI',
    answers: 'What the four digits at the start of a card message mean, and which messages belong together',
    tools: ['iso8583-parser', 'iso8583-compare'],
    example: { tool: 'iso8583-parser', sample: 'ascii', label: 'Read a sample 0200 message' },
    caveat: 'Card networks decide which message types they use and for what, so treat the specification of your network as the last word.',
    published: '2026-12-24',
  },
  {
    slug: 'iso8583-response-codes',
    title: 'ISO 8583 response codes (field 39) explained',
    lead: 'Field 39 of a response gives the answer to a request: approved, declined with a reason, or not processed. Here are the codes of the 1987 edition in groups, with what each one tells you and what it leaves open.',
    description:
      'What the response code in field 39 of an ISO 8583 message means: 00 approved, 05 do not honour, 51 not sufficient funds, 54 expired card, 55 incorrect PIN, 91 issuer or switch inoperative and the others in groups, why networks differ, the three-digit codes of the 1993 edition, and example responses to open in a parser.',
    about: 'ISO 8583 · field 39',
    answers: 'What a response code such as 05, 51 or 91 says about a card transaction, and what it does not say',
    tools: ['iso8583-parser', 'iso8583-compare'],
    example: { tool: 'iso8583-compare', sample: 'declined', label: 'See a sample decline with code 05' },
    caveat: 'Card networks change some meanings and add codes of their own, so treat the code list of your network as the last word.',
    published: '2026-12-24',
  },
  {
    slug: 'iso8583-field-55-emv-data',
    title: 'ISO 8583 field 55: the EMV chip data, tag by tag',
    lead: 'Field 55 carries what a chip card and a terminal tell the issuer: the cryptogram, the counters and the terminal’s own checks. Here is how the field is laid out, which tags to expect in a request and in a response, and what goes wrong when you read it.',
    description:
      'What ISO 8583 field 55 (ICC data) contains and how to read it: the tag, length and value layout, an example decoded tag by tag (9F26, 9F27, 9F10, 95, 9F34 and others), the tags EMV Book 4 expects in a request and in a response, chip data that travels in other fields, and common mistakes with the length.',
    about: 'ISO 8583 · field 55',
    answers: 'Which chip data travels in field 55 of a card message, and how to take it apart',
    tools: ['iso8583-parser', 'emv-tlv-decoder', 'iso8583-compare'],
    example: { tool: 'iso8583-parser', sample: 'emv', label: 'Read a sample message with field 55' },
    caveat: 'Card networks decide which tags field 55 carries and how it is coded, so treat the specification of your network as the last word.',
    published: '2026-12-24',
  },
  {
    slug: 'emv-tag-9f34-cvm-results',
    title: 'EMV tag 9F34 (CVM Results) explained, byte by byte',
    lead: 'The CVM Results are three bytes in which a payment terminal records how the cardholder was verified: the method, the condition under which the card allowed it, and the result. Here is what each byte means and how to read values such as 420300, 1F0302 and 3F0000.',
    description:
      'What EMV tag 9F34, the CVM Results, means: the method in byte 1 (offline PIN, online PIN, signature, no CVM), the condition in byte 2, the result in byte 3, values you will meet such as 420300, 410302, 1E0300, 1F0302 and 3F0000, how the terminal fills the tag in, and how to read it with the TVR and the TSI.',
    about: 'EMV · tag 9F34',
    answers: 'How the cardholder was verified in a chip transaction, and why “unknown” is a normal result',
    tools: ['emv-tlv-decoder', 'iso8583-parser'],
    example: { tool: 'emv-tlv-decoder', sample: 'auth', label: 'Decode a sample that holds tag 9F34' },
    caveat: 'Card schemes, contactless kernels and issuers add their own rules on top of the EMV specifications, so treat their documentation as the last word.',
    published: '2026-12-24',
  },
];

// Pages about the site itself, in the order of the footer. Each has its text in src/pages/<slug>.html.
export const pages = [
  {
    slug: 'about',
    name: 'About',
    title: 'About – what the site is and who runs it',
    h1: 'About this site',
    description:
      'What Pay File Tools is, who it is for, how the tools work without uploading anything, what they are built on, what they do not do, and who runs the site.',
    updated: '2026-12-24',
  },
  {
    slug: 'how-we-test',
    name: 'How we test',
    title: 'How the tools are tested',
    h1: 'How the tools are tested',
    description:
      'How Pay File Tools checks its tools before anything is published: the rule never to guess, the automated tests, the comparison with the specifications, the checks in a browser, and what is not tested.',
    updated: '2026-12-25',
  },
  {
    slug: 'updates',
    name: 'What’s new',
    title: 'What’s new',
    h1: 'What’s new',
    description: 'What has been added to Pay File Tools or changed on it, newest first: new tools, new guides and corrections.',
  },
  {
    slug: 'contact',
    name: 'Contact',
    title: 'Contact – report a problem or suggest a tool',
    h1: 'Contact',
    description:
      'How to reach Pay File Tools by email, what to include when a tool reads a message wrongly, and why you should not send real statements or card data.',
    updated: '2026-12-23',
  },
  {
    slug: 'privacy',
    name: 'Privacy',
    title: 'Privacy – your data stays in your browser',
    h1: 'Privacy',
    description:
      'These tools process payment messages and bank statements in your browser. Nothing you paste or open is uploaded, stored or logged.',
    updated: '2026-12-24',
  },
  {
    slug: 'terms',
    name: 'Terms',
    title: 'Terms of use',
    h1: 'Terms of use',
    description:
      'The terms for using Pay File Tools: the tools are free and come without a warranty, results have to be checked before you rely on them, and the names of standards belong to their owners.',
    updated: '2026-12-23',
  },
];

// What changed on the site, newest first. The footer shows the date of the first entry, so add
// an entry whenever something a visitor would notice is published.
export const updates = [
  {
    release: 9,
    date: '2026-12-25',
    title: 'Two corrections to Release 8 in the ISO 8583 tools',
    items: [
      'ISO 8583 message compare: while the page offers to read a complete message that starts further into a pasted text, such as after the date and the level of a log line, the comparison of the text as it stands is folded away, with its copy and download buttons and its summary. In Release 8 that comparison stood under the offer and could be copied or saved before the offer was taken: for a log line it named a message type made of the first digits of the date, and listed fields as different that are the same in the two messages. The folded comparison can still be opened by its own line. A message that breaks off, with nothing to offer, is compared in part as before, with a warning.',
      'ISO 8583 parser and message compare: a header that the page skipped because you took its offer for a dump is no longer kept for the next text. In Release 8, after “Skip 5 bytes and read it”, Clear and a built-in sample, the sample was read from its sixth byte and came out as another message with an error. The number of header bytes now goes back to what it was as soon as the text changes. A number that you enter yourself stays.',
      'ISO 8583 parser: a built-in sample is always read with the settings that read it: no header bytes to skip, and the encoding detected. “Mask card data” stays as you set it.',
    ],
  },
  {
    release: 8,
    date: '2026-12-25',
    title: 'Messages straight from a log, and shorter ways through the site',
    items: [
      'ISO 8583 parser and message compare: a hex dump with an address column, as hexdump, xxd or a packet analyser prints it, is read as it is, without the addresses and the text column.',
      'ISO 8583 parser and message compare: when the text is a log line, or the message follows a length or a transport header, the place where a complete message starts is shown and is read at the press of a button. Until then, what was read from the first character is folded away and not shown as the result. Nothing is offered for a message that is not complete.',
      'Every tool: when a text belongs to another tool of the site, for example an MT103 pasted into the statement converter, the page names that tool and links to it.',
      'MT940 and camt.053 converters: the column separator and the decimal mark start from the language of your browser, and a line says so. The copy button now copies a table that a spreadsheet pastes into columns.',
      'EMV TLV decoder: data that ends with the status word 90 00 gets a note that says what those two bytes may be. Dumps with an address column are read here too.',
      'MT940 and camt.053 converters: when the balance check fails, the downloaded file says so in its name (statement-balance-mismatch.csv), and a line next to the download button says it too. The rows and the columns of the file are unchanged.',
      'Every export: when a table holds values that Excel would change by itself, such as 000123 or a number of more than 15 digits, a line under the buttons names the columns and says how to keep them as text.',
      'Every tool page says above its input box that the data stays in your browser, and under a result how to tell us that it is wrong. Every guide starts with a button that opens a worked sample in its tool.',
    ],
  },
  {
    release: 7,
    date: '2026-12-24',
    title: 'Compare two ISO 8583 messages, and take the result with you from every tool',
    items: [
      'New tool: ISO 8583 message compare. Paste two messages, such as a request and its response, and see field by field what is the same, what differs and what only one of them has. The EMV data of field 55 is compared tag by tag. For a request and its response the tool warns when the fields that tie the two together differ. Card data is masked from the start, and a short summary without field values can be copied for a ticket.',
      'SWIFT MT parser, ISO 20022 XML viewer, IBAN validator, EMV TLV decoder and ISO 8583 parser: the result can now be copied as a table for a spreadsheet and downloaded as CSV or JSON. With “Mask card data” on, the copy and the files are masked as the page is.',
      'MT940 and camt.053 converters: next to the CSV, the statements and their entries can be downloaded as JSON.',
      'EMV TLV decoder and ISO 8583 parser: you can choose how the TVR (tag 95) is read, as contact chip data or as contactless Kernel 2 data. Without a choice both readings are given, as before.',
      'New page: how the tools are tested, and what is not tested.',
    ],
  },
  {
    release: 6,
    date: '2026-12-24',
    title: 'Five guides on card messages and chip data',
    items: [
      'New guide: EMV tag 95, the Terminal Verification Results, bit by bit, with a decoder on the page. It covers EMV 4.4 for a contact chip and the differences in contactless Kernel 2.',
      'New guide: the ISO 8583 message type indicator. What each of the four digits means, which messages belong together, and how 0100, 0110, 0200, 0420 and 0800 are used.',
      'New guide: ISO 8583 response codes in field 39. The codes of the 1987 edition in groups, where card networks differ, and how field 39 relates to EMV tag 8A.',
      'New guide: ISO 8583 field 55. Which chip data travels in it, how to take it apart tag by tag, and what goes wrong with its length.',
      'New guide: EMV tag 9F34, the CVM Results, byte by byte, with the values seen most often and what each one leaves open.',
      'Every example in these guides is a link that opens it in the ISO 8583 parser or the EMV TLV decoder.',
      'Samples: the payer in the MT103, MT940, camt.053 and pacs.008 samples is now a made-up company in Amsterdam with the Dutch example IBAN, and the first sample of the IBAN validator is that IBAN. The card samples have a German terminal and merchant, to go with their amount in euro. The guides on MT103 and MT940 show the same data.',
    ],
  },
  {
    release: 5,
    date: '2026-12-24',
    title: 'Masking that holds in a contrast theme, and an export that always belongs to the text in the box',
    items: [
      'ISO 8583 parser and EMV TLV decoder: with “Mask card data” on, the box with the pasted text is now taken off the page. In Release 4 its text was only drawn in a transparent colour, which a system contrast theme showed in full and a screen reader could read out. A masked box takes a pasted message, a sample or a dropped file, and no typing.',
      'The same two tools say more plainly that masking is partial: private fields and proprietary data objects are shown as they are.',
      'MT940 and camt.053 converters: when the encoding of an opened file is not certain, a warning with a button to the list of encodings now stands next to the CSV buttons. On a phone the line under the input box was off screen by the time the result appeared.',
      'MT940 and camt.053 converters: the CSV buttons are switched off from the moment the text in the box changes until the new result is shown. Before, a click in that quarter of a second saved the CSV of the statement that had been in the box before.',
      'The same converters: a statement that was pasted or edited by hand is saved as statement.csv, no longer under the name of the file that was opened before it.',
      'A long file name is wrapped inside its notice. On a phone it used to make the whole page wider than the screen.',
      'EMV TLV decoder: the page no longer says that every tag is named, and its example of an amount says that the value is in minor units of a currency given elsewhere.',
      'A new mark for the site, and a shorter top of the home page with a link that opens the sample statement in the converter. A link to an example now brings its result on screen, which matters on a phone.',
    ],
  },
  {
    release: 4,
    date: '2026-12-24',
    title: 'Masked card data, a choice of file encoding, and Kernel 2 in the TVR',
    items: [
      'ISO 8583 parser and EMV TLV decoder: a new switch, “Mask card data”. While it is on, the text in the box is hidden, a card number keeps only its first six and last four digits, and track data beyond the expiry date and service code, cardholder names and PIN data are hidden. A card number that the message repeats in another field is masked there too.',
      'Every tool that opens a file: a line under the box now says how the file was read, and you can read the same file again in another encoding, among them Windows-1251, CP866 and KOI8-R for Cyrillic text. A file that is not UTF-8 and does not name its encoding is no longer taken for Windows-1252 without a word.',
      'EMV TLV decoder and ISO 8583 parser: tag 95 and the action codes name both readings wherever contact chip (EMV 4.4) and contactless Kernel 2 (Book C-2, version 2.10) differ. That is now also the case for byte 3 bit 3 and for the bits of bytes 1 to 4 that Kernel 2 reserves, and no longer only for the last four bits of byte 5.',
    ],
  },
  {
    release: 3,
    date: '2026-12-24',
    title: 'Nothing lost and nothing borrowed in the statement converters',
    items: [
      'MT940 to CSV and SWIFT MT parser: a file that mixes statements with and without SWIFT headers is read in full. Before, a statement without headers was dropped from such a file without a word.',
      'MT940 to CSV: a note on the whole statement (a :86: after the closing balance) is no longer taken for the description of the last statement line.',
      'camt.053 to CSV: the column “Bank reference” holds only a reference of the bank (AcctSvcrRef). The transaction ID (TxId) has a column of its own, after the end-to-end ID.',
      'camt.053 to CSV: a reversal marked with 1 is read like one marked with true.',
      'camt.053 to CSV: the balance check is shown in the currency of the balances. An account currency that contradicts them is pointed out, and an entry without a currency no longer gets the currency of the account.',
      'camt.053 to CSV: an entry without a status, or with a status of the bank’s own, is no longer counted as booked. The page says “Balance check not done” and names the entry.',
      'camt.053 to CSV: amounts written as +100.00, .50 or 100.000000 are read.',
      'Both converters say so when a file holds the same statement twice. MT940 to CSV also says so when the pages of a statement do not meet, and when a statement names no account.',
      'The name of a downloaded CSV that is incomplete ends in “-incomplete”.',
      'XML that gives one attribute twice is refused. An “&” that is not written as “&amp;” is read as it stands and pointed out.',
      'ISO 20022 XML viewer: the message type is taken from the namespace the message is in, not from one that is only declared. A header that announces another number of transactions than the message holds is pointed out, and so is a date that does not exist.',
      'EMV TLV decoder: a date or a time that cannot be, such as 30 February or 25:79:99, is marked.',
      'IBAN validator: Brazil follows release 103 of the IBAN registry (September 2026), in which the bank code and the account type can be letters or digits.',
      'Every release has a number, shown at the foot of each page.',
    ],
  },
  {
    release: 2,
    date: '2026-12-24',
    title: 'Stricter checks in the statement converters',
    items: [
      'MT940 to CSV: statements that follow each other in one file with nothing between them are now kept apart. Before, their lines could end up under the account of the last statement.',
      'MT940 and camt.053 to CSV: balances in two different currencies are no longer compared. The page says “Balance check not done” and gives the reason.',
      'camt.053 to CSV: an entry without a credit or debit mark, or without an amount, is no longer exported with a guess. It is named above the result and left out, and the download button says that the CSV is incomplete.',
      'camt.053 to CSV: a batch entry is split into its transactions only when their amounts add up to the booked amount.',
      'Both converters warn about a date that does not exist, such as 30 February.',
      'On a phone, the results of the ISO 8583 parser, the SWIFT MT parser and the IBAN validator no longer have to be swiped sideways.',
      'The sample buttons are named as samples, and a sample no longer replaces text of your own without asking.',
    ],
  },
  {
    release: 1,
    date: '2026-12-23',
    title: 'The site opens',
    items: [
      'Seven tools: MT940 and camt.053 to CSV converters, SWIFT MT parser, ISO 20022 XML viewer, IBAN validator, EMV TLV decoder and ISO 8583 parser.',
      'Five guides to bank statement and payment message formats.',
      'The EMV TLV decoder names the bits of the TVR, the Application Interchange Profile, the Terminal Capabilities and the CVM codes as EMV 4.4 does, including XDA and biometric verification.',
      'Pages about the site itself: what it is and who runs it, how to reach us, and the terms of use.',
    ],
  },
];
