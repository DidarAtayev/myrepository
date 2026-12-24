// Sample messages for the "Load sample" buttons and for the tests.
// All parties, accounts and references are fictional; BICs ending in 0 are test-and-training codes,
// the IBANs are the published registry examples and the card number is a well-known test PAN.

export const MT103 = `{1:F01EXMPNL20AXXX0000000000}{2:I103EXMPDEF0XXXXN}{3:{108:MT103 001}{121:c8b66b47-2bd9-48fe-be90-93c2096f27d2}}{4:
:20:PAY-2026-000123
:23B:CRED
:32A:261215EUR12500,00
:33B:EUR12500,00
:50K:/NL91ABNA0417164300
EXAMPLE TRADING B.V.
VOORBEELDSTRAAT 12
AMSTERDAM, NETHERLANDS
:52A:EXMPNL20
:57A:EXMPDEF0
:59:/DE89370400440532013000
MUSTER GMBH
HAUPTSTRASSE 1
60311 FRANKFURT AM MAIN
:70:INVOICE 2026-1187
:71A:SHA
-}{5:{CHK:123456789ABC}}`;

export const MT940 = `{1:F01EXMPNL20AXXX0000000000}{2:I940EXMPDEF0XXXXN}{4:
:20:STMT-20261216
:25:NL91ABNA0417164300
:28C:00245/001
:60F:C261214EUR25000,00
:61:2612151215C12500,00NTRFINV-2026-1187//FT26349000123
Incoming payment
:86:MUSTER GMBH INVOICE 2026-1187
:61:2612151215D1840,50NTRFSUP-88213//FT26349000456
:86:ACME SUPPLIES LTD ORDER 88213
:61:2612151215D35,00NCHGNONREF//CH26349000789
:86:MONTHLY ACCOUNT FEE
:61:2612161216C320,75NTRFREFUND-4471//FT26350000111
:86:NORTHWIND SARL REFUND 4471
:62F:C261216EUR35945,25
:64:C261216EUR35945,25
-}`;

export const CAMT053 = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
  <BkToCstmrStmt>
    <GrpHdr>
      <MsgId>STMT-20261216-0001</MsgId>
      <CreDtTm>2026-12-16T18:05:00+01:00</CreDtTm>
    </GrpHdr>
    <Stmt>
      <Id>245</Id>
      <ElctrncSeqNb>245</ElctrncSeqNb>
      <CreDtTm>2026-12-16T18:05:00+01:00</CreDtTm>
      <Acct>
        <Id><IBAN>NL91ABNA0417164300</IBAN></Id>
        <Ccy>EUR</Ccy>
        <Ownr><Nm>Example Trading B.V.</Nm></Ownr>
      </Acct>
      <Bal>
        <Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp>
        <Amt Ccy="EUR">25000.00</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Dt><Dt>2026-12-15</Dt></Dt>
      </Bal>
      <Bal>
        <Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp>
        <Amt Ccy="EUR">35945.25</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Dt><Dt>2026-12-16</Dt></Dt>
      </Bal>
      <Ntry>
        <Amt Ccy="EUR">12500.00</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Sts><Cd>BOOK</Cd></Sts>
        <BookgDt><Dt>2026-12-15</Dt></BookgDt>
        <ValDt><Dt>2026-12-15</Dt></ValDt>
        <AcctSvcrRef>FT26349000123</AcctSvcrRef>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>RCDT</Cd><SubFmlyCd>XBCT</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls>
          <TxDtls>
            <Refs><EndToEndId>INV-2026-1187</EndToEndId></Refs>
            <RltdPties>
              <Dbtr><Pty><Nm>Muster GmbH</Nm></Pty></Dbtr>
              <DbtrAcct><Id><IBAN>DE89370400440532013000</IBAN></Id></DbtrAcct>
            </RltdPties>
            <RmtInf><Ustrd>Invoice 2026-1187</Ustrd></RmtInf>
          </TxDtls>
        </NtryDtls>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">1840.50</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <Sts><Cd>BOOK</Cd></Sts>
        <BookgDt><Dt>2026-12-15</Dt></BookgDt>
        <ValDt><Dt>2026-12-15</Dt></ValDt>
        <AcctSvcrRef>FT26349000456</AcctSvcrRef>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>ICDT</Cd><SubFmlyCd>XBCT</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls>
          <TxDtls>
            <Refs><EndToEndId>SUP-88213</EndToEndId></Refs>
            <RltdPties>
              <Cdtr><Pty><Nm>Smith &amp; Sons Supplies Ltd</Nm></Pty></Cdtr>
              <CdtrAcct><Id><IBAN>GB82WEST12345698765432</IBAN></Id></CdtrAcct>
            </RltdPties>
            <RmtInf><Ustrd>Order 88213</Ustrd></RmtInf>
          </TxDtls>
        </NtryDtls>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">35.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <Sts><Cd>BOOK</Cd></Sts>
        <BookgDt><Dt>2026-12-15</Dt></BookgDt>
        <ValDt><Dt>2026-12-15</Dt></ValDt>
        <AcctSvcrRef>CH26349000789</AcctSvcrRef>
        <BkTxCd><Domn><Cd>ACMT</Cd><Fmly><Cd>MDOP</Cd><SubFmlyCd>CHRG</SubFmlyCd></Fmly></Domn></BkTxCd>
        <AddtlNtryInf>Monthly account fee</AddtlNtryInf>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">320.75</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Sts><Cd>BOOK</Cd></Sts>
        <BookgDt><Dt>2026-12-16</Dt></BookgDt>
        <ValDt><Dt>2026-12-16</Dt></ValDt>
        <AcctSvcrRef>FT26350000111</AcctSvcrRef>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>RCDT</Cd><SubFmlyCd>ESCT</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls>
          <TxDtls>
            <Refs><EndToEndId>REFUND-4471</EndToEndId></Refs>
            <RltdPties>
              <Dbtr><Pty><Nm>Northwind SARL</Nm></Pty></Dbtr>
              <DbtrAcct><Id><IBAN>FR1420041010050500013M02606</IBAN></Id></DbtrAcct>
            </RltdPties>
            <RmtInf><Ustrd>Refund 4471</Ustrd></RmtInf>
          </TxDtls>
        </NtryDtls>
      </Ntry>
    </Stmt>
  </BkToCstmrStmt>
</Document>`;

export const PACS008 = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>PAY-2026-000123</MsgId>
      <CreDtTm>2026-12-15T09:30:00+01:00</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <SttlmInf><SttlmMtd>INDA</SttlmMtd></SttlmInf>
    </GrpHdr>
    <CdtTrfTxInf>
      <PmtId>
        <InstrId>PAY-2026-000123</InstrId>
        <EndToEndId>INV-2026-1187</EndToEndId>
        <UETR>c8b66b47-2bd9-48fe-be90-93c2096f27d2</UETR>
      </PmtId>
      <IntrBkSttlmAmt Ccy="EUR">12500.00</IntrBkSttlmAmt>
      <IntrBkSttlmDt>2026-12-15</IntrBkSttlmDt>
      <InstdAmt Ccy="EUR">12500.00</InstdAmt>
      <ChrgBr>SHAR</ChrgBr>
      <InstgAgt><FinInstnId><BICFI>EXMPNL20</BICFI></FinInstnId></InstgAgt>
      <InstdAgt><FinInstnId><BICFI>EXMPDEF0</BICFI></FinInstnId></InstdAgt>
      <Dbtr>
        <Nm>Example Trading B.V.</Nm>
        <PstlAdr>
          <StrtNm>Voorbeeldstraat</StrtNm>
          <BldgNb>12</BldgNb>
          <TwnNm>Amsterdam</TwnNm>
          <Ctry>NL</Ctry>
        </PstlAdr>
      </Dbtr>
      <DbtrAcct><Id><IBAN>NL91ABNA0417164300</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BICFI>EXMPNL20</BICFI></FinInstnId></DbtrAgt>
      <CdtrAgt><FinInstnId><BICFI>EXMPDEF0</BICFI></FinInstnId></CdtrAgt>
      <Cdtr>
        <Nm>Muster GmbH</Nm>
        <PstlAdr>
          <StrtNm>Hauptstrasse</StrtNm>
          <BldgNb>1</BldgNb>
          <PstCd>60311</PstCd>
          <TwnNm>Frankfurt am Main</TwnNm>
          <Ctry>DE</Ctry>
        </PstlAdr>
      </Cdtr>
      <CdtrAcct><Id><IBAN>DE89370400440532013000</IBAN></Id></CdtrAcct>
      <RmtInf><Ustrd>Invoice 2026-1187</Ustrd></RmtInf>
    </CdtTrfTxInf>
  </FIToFICstmrCdtTrf>
</Document>`;

// EMV data from an online authorisation request (the content of ISO 8583 field 55) plus card data.
export const TLV_AUTH =
  '9F26081A2B3C4D5E6F70819F2701809F100706010A03A0A8009F37041F2E3D4C9F3602003C950500000480009A032612159C01009F02060000000125005F2A020978820239009F1A0202769F03060000000000009F3303E0F8C89F34034203009F3501229F1E0831323334353637388407A00000000310109F0902008C9F4104000001235F3401015A08411111111111111157134111111111111111D29122010000012300000F5F2403291231500B5649534120435245444954';

// Response to SELECT of the contactless payment directory (PPSE): nested templates.
export const TLV_FCI =
  '6F30840E325041592E5359532E4444463031A51EBF0C1B61194F07A0000000031010500B5649534120435245444954870101';

// 0200 financial request, everything in ASCII, bitmap as hex characters.
export const ISO8583_ASCII =
  '0200723C448128E0800016411111111111111100000000000001250012150930000001231330001215291254110510006123456374111111111111111=29122010000012300000634909000123TERM0001MERCHANT0000001EXAMPLE STORE          BERLIN         DE978';

// 0210 financial response, packed BCD numerics and a binary bitmap, shown as a hex dump.
export const ISO8583_BCD =
  '0210723800000E8080001641111111111111110000000000000125001215093001000123133000121536333439303930303031323341314232433330305445524D303030310978';

// 0100 authorisation request with EMV data in field 55, packed BCD, shown as a hex dump.
export const ISO8583_EMV =
  '0100723C448108E082001641111111111111110000000000000125001215093000000123133000121529125411005100061234563633343930393030303132335445524D303030314D45524348414E54303030303030314558414D504C452053544F5245202020202020202020204245524C494E2020202020202020204445097801369F26081A2B3C4D5E6F70819F2701809F100706010A03A0A8009F37041F2E3D4C9F3602003C950500000480009A032612159C01009F02060000000125005F2A020978820239009F1A0202769F03060000000000009F3303E0F8C89F34034203009F3501229F1E0831323334353637388407A00000000310109F0902008C9F4104000001235F340101';

export const IBANS = ['NL91 ABNA 0417 1643 00', 'DE89 3704 0044 0532 0130 00', 'GB82 WEST 1234 5698 7654 32'];

// Responses for the tool that sets two messages side by side. Each answers the sample 0200 above and is the
// sample 0210 with one thing changed: declined with code 05, another trace number in field 11, another
// amount in field 4, and cut off after three bytes of field 41. A test builds each of them again.
export const ISO8583_RESPONSES = {
  declined:
    '0210723800000A8080001641111111111111110000000000000125001215093001000123133000121536333439303930303031323330355445524D303030310978',
  otherTrace:
    '0210723800000E8080001641111111111111110000000000000125001215093001000124133000121536333439303930303031323341314232433330305445524D303030310978',
  otherAmount:
    '0210723800000E8080001641111111111111110000000000000129501215093001000123133000121536333439303930303031323341314232433330305445524D303030310978',
  cutOff:
    '0210723800000E808000164111111111111111000000000000012500121509300100012313300012153633343930393030303132334131423243333030544552',
};

// A request and its response with chip data: the examples of the guide to field 55.
export const ISO8583_PAIR_EMV = [
  `0100723C068008C0820016411111111111111100000000000001250012150930000001231330001215291200510001003633343930393030303132335445524D303030314D45524348414E5430303030303031097800919F26081A2B3C4D5E6F70819F2701809F100706010A03A0A8009F37041F2E3D4C9F3602003C950500000480009A032612159C01009F02060000000125005F2A020978820239009F1A0202769F34034203009F3303E0F8C89F350122`,
  `0110723800000E8082001641111111111111110000000000000125001215093000000123133000121536333439303930303031323341314232433330305445524D3030303109780032910A5A6B7C8D9E0F1122303072129F18040000000186098418000004AABBCCDD`,
];
