"""Generate spike fixture .docx exercising numbering, fillable fields, unknown XML, etc.
Usage: python3 -I make_fixture.py OUT.docx
"""
import sys, zipfile

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
NS = (f'xmlns:w="{W}" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
      'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" '
      'xmlns:x="urn:oawriter-spike" mc:Ignorable="w14 x"')

def r(text, b=False, i=False, hl=None):
    rpr = ''
    if b: rpr += '<w:b/>'
    if i: rpr += '<w:i/>'
    if hl: rpr += f'<w:highlight w:val="{hl}"/>'
    rpr = f'<w:rPr>{rpr}</w:rPr>' if rpr else ''
    return f'<w:r>{rpr}<w:t xml:space="preserve">{text}</w:t></w:r>'

def p(content, style=None, num=None, extra_ppr='', pid=None):
    ppr = ''
    if style: ppr += f'<w:pStyle w:val="{style}"/>'
    if num: ppr += f'<w:numPr><w:ilvl w:val="{num[1]}"/><w:numId w:val="{num[0]}"/></w:numPr>'
    ppr += extra_ppr
    ppr = f'<w:pPr>{ppr}</w:pPr>' if ppr else ''
    attr = f' w14:paraId="{pid}"' if pid else ''
    return f'<w:p{attr}>{ppr}{content}</w:p>'

# --- fillable field variants -------------------------------------------------
def sdt_field(n):
    return (f'<w:sdt><w:sdtPr><w:rPr><w:highlight w:val="yellow"/></w:rPr>'
            f'<w:alias w:val="Field {n}"/><w:tag w:val="fp-field:{n}"/><w:id w:val="{1000+int(n)}"/>'
            f'<w:placeholder><w:docPart w:val="FPField{n}"/></w:placeholder><w:showingPlcHdr/><w:text/></w:sdtPr>'
            f'<w:sdtContent>{r(f"[{n}]", hl="yellow")}</w:sdtContent></w:sdt>')

def fld(instr, result, ffdata=''):
    return ('<w:r><w:fldChar w:fldCharType="begin">' + ffdata + '</w:fldChar></w:r>'
            f'<w:r><w:instrText xml:space="preserve"> {instr} </w:instrText></w:r>'
            '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
            + r(result, hl='yellow') +
            '<w:r><w:fldChar w:fldCharType="end"/></w:r>')

macrobutton = fld('MACROBUTTON NoMacro [2]', '[2]')
formtext = ('<w:bookmarkStart w:id="0" w:name="Text3"/>' +
            fld('FORMTEXT', '[3]', '<w:ffData><w:name w:val="Text3"/><w:enabled/><w:calcOnExit w:val="0"/>'
                '<w:textInput><w:default w:val="[3]"/></w:textInput></w:ffData>') +
            '<w:bookmarkEnd w:id="0"/>')
fillin = fld('FILLIN "Enter the claim number" \\d "[4]"', '[4]')

body = ''.join([
    p(r('UNITED STATES PATENT AND TRADEMARK OFFICE', b=True), style='Heading1'),
    p(r('Notice of Pre-AIA or AIA Status'), style='OAHeading'),
    p(r('The present application, filed on or after March 16, 2013, is being examined under the first inventor to file provisions of the AIA.'), style='OANumbered', pid='1A2B3C01'),
    p(r('Claims 1-20 are pending.'), style='OANumbered'),
    p(r('Unnumbered plain paragraph between numbered ones.')),
    p(r('Third numbered paragraph (numbering must continue at 3).'), style='OANumbered'),
    p(r('Sub item (a) via ilvl 1.'), style='OANumbered', num=(1, 1)),
    p(r('Sub item (b) via ilvl 1.'), style='OANumbered', num=(1, 1)),
    p(r('Fourth numbered paragraph.'), style='OANumbered'),
    p(r('Restarted list item (must show 1.) via num 2 startOverride.'), num=(2, 0)),
    p(r('Quoted statute text, indented.', i=True), style='OAQuote'),
    # field variants
    p(r('SDT plain-text content control: claim ') + sdt_field('1') + r(' is rejected.'), style='OANumbered'),
    p(r('MACROBUTTON placeholder: claim ') + macrobutton + r(' is rejected.'), style='OANumbered'),
    p(r('Legacy FORMTEXT field: claim ') + formtext + r(' is rejected.'), style='OANumbered'),
    p(r('FILLIN field: claim ') + fillin + r(' is rejected.'), style='OANumbered'),
    # block sdt tagging a form paragraph
    ('<w:sdt><w:sdtPr><w:tag w:val="fp:7.03.aia"/><w:id w:val="2000"/></w:sdtPr><w:sdtContent>'
     + p(r('Block-level content control tagged fp:7.03.aia (FP-id marker).'), style='OANumbered')
     + '</w:sdtContent></w:sdt>'),
    # unknown XML (ignorable namespace) inside a paragraph
    p('<x:spikeMarker x:keep="must-survive-roundtrip"/>' + r('Paragraph carrying unknown ignorable XML.')),
    # table
    '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>'
    '<w:tblGrid><w:gridCol w:w="4680"/><w:gridCol w:w="4680"/></w:tblGrid>'
    + ''.join('<w:tr>' + ''.join(f'<w:tc><w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>{p(r(c))}</w:tc>' for c in row) + '</w:tr>'
              for row in [('Claim', 'Reference'), ('1', 'Smith US 1,234,567')])
    + '</w:tbl>',
    # comment
    p('<w:commentRangeStart w:id="0"/>' + r('Commented text.') + '<w:commentRangeEnd w:id="0"/>'
      '<w:r><w:commentReference w:id="0"/></w:r>'),
    p(r('Any inquiry concerning this communication should be directed to examiner.')),
])

sect = ('<w:sectPr><w:headerReference w:type="default" r:id="rIdHdr"/><w:footerReference w:type="default" r:id="rIdFtr"/>'
        '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>')
document = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document {NS}><w:body>{body}{sect}</w:body></w:document>'

def lvl(i, fmt, text, ind):
    return (f'<w:lvl w:ilvl="{i}"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/><w:lvlText w:val="{text}"/>'
            f'<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="{ind}" w:hanging="720"/></w:pPr></w:lvl>')

numbering = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="{W}">'
             '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>'
             + lvl(0, 'decimal', '%1.', 720).replace('<w:lvlJc', '<w:pStyle w:val="OANumbered"/><w:lvlJc')
             + lvl(1, 'lowerLetter', '(%2)', 1440) + lvl(2, 'lowerRoman', '(%3)', 2160) +
             '</w:abstractNum>'
             '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'
             '<w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>'
             '</w:numbering>')

styles = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="{W}">'
          '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>'
          '<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="480" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
          '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
          '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>'
          '<w:style w:type="paragraph" w:customStyle="1" w:styleId="OAHeading"><w:name w:val="OA Heading"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>'
          '<w:style w:type="paragraph" w:customStyle="1" w:styleId="OANumbered"><w:name w:val="OA Numbered"/><w:basedOn w:val="Normal"/><w:qFormat/>'
          '<w:pPr><w:numPr><w:numId w:val="1"/></w:numPr><w:ind w:firstLine="0"/></w:pPr></w:style>'
          '<w:style w:type="paragraph" w:customStyle="1" w:styleId="OAQuote"><w:name w:val="OA Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="1440" w:right="720"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr></w:style>'
          '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>'
          + ''.join(f'<w:{s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>' for s in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV')) +
          '</w:tblBorders></w:tblPr></w:style>'
          '</w:styles>')

hdr = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:hdr {NS}>{p(r("Application/Control Number: 18/123,456"))}</w:hdr>'
ftr = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr {NS}>'
       + p(r('Page ') + fld('PAGE', '1'), extra_ppr='<w:jc w:val="center"/>') + '</w:ftr>')
comments = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:comments xmlns:w="{W}">'
            '<w:comment w:id="0" w:author="SPE" w:date="2026-11-27T00:00:00Z" w:initials="S">'
            f'<w:p>{r("Please cite the paragraph.")}</w:p></w:comment></w:comments>')
settings = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="{W}">'
            '<w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>')
custom_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<oaSpike xmlns="urn:oawriter-spike"><untouched>byte-identical please</untouched></oaSpike>'

CT = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
      '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
      '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>'
      '</Types>')
RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>')
DOC_RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rIdSty" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            '<Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'
            '<Relationship Id="rIdSet" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>'
            '<Relationship Id="rIdHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'
            '<Relationship Id="rIdFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
            '<Relationship Id="rIdCmt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>'
            '<Relationship Id="rIdCx" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/>'
            '</Relationships>')

with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', CT)
    z.writestr('_rels/.rels', RELS)
    z.writestr('word/_rels/document.xml.rels', DOC_RELS)
    z.writestr('word/document.xml', document)
    z.writestr('word/styles.xml', styles)
    z.writestr('word/numbering.xml', numbering)
    z.writestr('word/settings.xml', settings)
    z.writestr('word/header1.xml', hdr)
    z.writestr('word/footer1.xml', ftr)
    z.writestr('word/comments.xml', comments)
    z.writestr('customXml/item1.xml', custom_xml)
print('wrote', sys.argv[1])
