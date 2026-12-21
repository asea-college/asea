"""Local DOCX/HWP/HWPX interchange; originals and explicit loss reports are retained."""
from __future__ import annotations
import base64,copy,hashlib,io,json,mimetypes,re,tempfile,uuid,zipfile
from pathlib import Path
from format_deps import load
load()
try:
    from lxml import etree as E
except ImportError as exc:
    raise RuntimeError('이 Python에서 파일 변환 라이브러리 lxml을 불러오지 못했습니다. HWP/HWPX 파일 저장은 Windows x64 Python 3.13 또는 3.14에서 지원합니다. 클립보드 복사는 바로 사용할 수 있습니다.') from exc
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from docx.table import Table
from docx.shared import Pt,Mm,RGBColor,Inches
from hwpx import HwpxDocument

DEFAULT_PAGE=dict(width=210,height=297,top=20,bottom=15,left=20,right=20,header=5,footer=15,gutter=0,binding='normal',grid='none',gridLines=40,gridChars=40)
def positive_line_height(value,default=1.0):
    try:
        import math
        value=float(value)
        return value if math.isfinite(value) and value>0 else default
    except (ValueError,TypeError):return default

def uid():return 'f'+uuid.uuid4().hex
def local(n):return E.QName(n).localname
def nodes(n,name):return [el for el in n.iter() if el is not n and isinstance(el.tag,str) and E.QName(el).localname==name]
def first(n,name):return next(iter(nodes(n,name)),None)
def color(v,default='#000000'):
    v=str(v or '').strip().lstrip('#')
    return '#'+v.upper() if re.fullmatch('[a-fA-F0-9]{6}',v) else default
def issue(out,b,message,feature='format'):
    if not any(i['blockId']==b and i['message']==message for i in out):out.append(dict(blockId=b,message=message,feature=feature))
def new_p(text='',style=None):return dict(id=uid(),kind='paragraph',text=text,level=None,literal=True,style={} if style is None else style,marks=[],links=[])
def runs(b):
    text=b.get('text','');points={0,len(text)}
    for m in b.get('marks',[])+b.get('links',[]):points.update((max(0,min(len(text),m['start'])),max(0,min(len(text),m['end']))))
    edges=sorted(points)
    for a,z in zip(edges,edges[1:]):
        if z<=a:continue
        style=copy.deepcopy(b.get('style',{}));style.setdefault('bold',b.get('kind')=='heading')
        for m in b.get('marks',[]):
            if m['start']<=a and m['end']>=z:style.update(m['style'])
        link=next((m for m in b.get('links',[]) if m['start']<=a and m['end']>=z),None)
        yield text[a:z],style,link
def safe_zip(data):
    z=zipfile.ZipFile(io.BytesIO(data))
    if len(z.infolist())>12000 or sum(i.file_size for i in z.infolist())>200_000_000:raise ValueError('문서 압축 크기가 너무 큽니다.')
    for i in z.infolist():
        if Path(i.filename).is_absolute() or '..' in Path(i.filename).parts:raise ValueError('잘못된 문서 경로')
    return z

def read_docx(data):
    safe_zip(data).close();doc=Document(io.BytesIO(data));out=[];warnings=[]
    def font_style(run,p):
        style={}
        candidates=[];s=p.style
        while s is not None and len(candidates)<12:candidates.append(s.font);s=s.base_style
        candidates=list(reversed(candidates))+[run.font]
        for f in candidates:
            for key,attr in [('bold','bold'),('italic','italic'),('underline','underline'),('strike','strike')]:
                v=getattr(f,attr,None)
                if v is not None:style[key]=bool(v)
            if f.name:style['fontFamily']=f.name
            if f.size:style['fontSize']=f.size.pt
            if f.color and f.color.rgb:style['color']='#'+str(f.color.rgb)
        rp=run._r.rPr
        if rp is not None:
            for name,key,factor in [('spacing','letterSpacing',1/15),('w','fontScale',1)]:
                v=rp.find(qn('w:'+name))
                if v is not None:
                    try:style[key]=float(v.get(qn('w:val')))*factor
                    except ValueError:pass
            sh=rp.find(qn('w:shd'))
            if sh is not None:style['background']=color(sh.get(qn('w:fill')),'transparent')
            rf=rp.find(qn('w:rFonts'))
            if rf is not None:style['fontFamily']=rf.get(qn('w:eastAsia')) or rf.get(qn('w:ascii')) or style.get('fontFamily','휴먼명조')
            if run.font.highlight_color is not None and 'background' not in style:
                palette={7:'#FFFF00',4:'#00FF00',6:'#FF0000',3:'#00FFFF',5:'#FF00FF',2:'#0000FF',1:'#000000'}
                style['background']=palette.get(int(run.font.highlight_color),'#FFFF00')
        return style
    def para(p):
        f=p.paragraph_format;s={};b=new_p('',s)
        if p.alignment is not None:s['align']={0:'left',1:'center',2:'right',3:'justify',4:'justify'}.get(int(p.alignment),'left')
        for name,key in [('space_after','paragraphGap'),('space_before','spaceBefore'),('left_indent','indentLeftPt'),('right_indent','indentRightPt'),('first_line_indent','firstLinePt')]:
            v=getattr(f,name)
            if v is not None:s[key]=v.pt
        if f.line_spacing is not None:
            if isinstance(f.line_spacing,float):s['lineHeight']=f.line_spacing
            elif hasattr(f.line_spacing,'pt'):s['lineHeightPt']=f.line_spacing.pt
        if f.page_break_before:b['pageBreakBefore']=True
        for part in p.iter_inner_content():
            pieces=part.runs if hasattr(part,'url') else [part]
            for r in pieces:
                start=len(b['text']);b['text']+=r.text;end=len(b['text']);rs=font_style(r,p)
                if rs and end>start:b['marks'].append(dict(start=start,end=end,style=rs))
                if hasattr(part,'url') and part.url:b['links'].append(dict(start=start,end=end,url=part.url,newWindow=True))
                for blip in r._r.xpath('.//a:blip'):
                    rid=blip.get(qn('r:embed'));target=p.part.related_parts.get(rid)
                    if target:
                        ext=first(r._r,'extent');cx=int(ext.get('cx','3810000')) if ext is not None else 3810000;cy=int(ext.get('cy','2540000')) if ext is not None else 2540000
                        b.setdefault('inlineImages',[]).append(dict(offset=end,image=dict(src='data:'+target.content_type+';base64,'+base64.b64encode(target.blob).decode(),width=cx/9525,height=cy/9525,align='left')))
        if p._p.xpath('.//w:footnoteReference|.//w:endnoteReference|.//w:commentReference'):issue(warnings,b['id'],'각주·미주·메모는 본문 편집에서 별도 개체로 표시하지 않습니다.','notes')
        if any(local(n) in ('oMath','object','wsp') for n in p._p.iter()):issue(warnings,b['id'],'수식·OLE·도형은 원본에는 보존되며 본문 재구성 시 다르게 표시될 수 있습니다.','object')
        return b
    for el in doc.element.body:
        if local(el)=='p':out.append(para(Paragraph(el,doc)))
        elif local(el)=='tbl':
            table=Table(el,doc);rows=[];opts=dict(header=False,tableAlign={0:'left',1:'center',2:'right'}.get(int(table.alignment) if table.alignment is not None else 0,'left'),cellMarks={},cellLinks={},cellStyles={},cellImages={},cellParagraphs={},widths=[]);b=dict(id=uid(),kind='table',level=None,text='',rows=rows,tableOptions=opts,headerRows=[])
            for ri,row in enumerate(table.rows):
                values=[]
                for ci,cell in enumerate(row.cells):
                    value='';marks=[];links=[];images=[]
                    for p in cell.paragraphs:
                        pb=para(p);shift=len(value);opts['cellParagraphs'].setdefault(f'{ri}:{ci}',[]).append(dict(start=shift,end=shift+len(pb['text']),style=pb['style']));value+=pb['text']+'\u2029';marks += [{**m,'start':m['start']+shift,'end':m['end']+shift} for m in pb['marks']];links += [{**m,'start':m['start']+shift,'end':m['end']+shift} for m in pb['links']];images += [m['image'] for m in pb.get('inlineImages',[])]
                    values.append(value[:-1] if value.endswith('\u2029') else value);key=f'{ri}:{ci}';opts['cellMarks'][key]=marks;opts['cellLinks'][key]=links
                    if images:opts['cellImages'][key]=images
                    st=opts['cellStyles'].setdefault(key,{'align':'left'})
                    if cell.vertical_alignment is not None:st['valign']={0:'top',1:'middle',3:'bottom'}.get(int(cell.vertical_alignment),'middle')
                    if cell.paragraphs and cell.paragraphs[0].alignment is not None:st['align']={0:'left',1:'center',2:'right',3:'justify'}.get(int(cell.paragraphs[0].alignment),'left')
                    tcpr=cell._tc.tcPr
                    sh=tcpr.find(qn('w:shd'))
                    if sh is not None:st['background']=color(sh.get(qn('w:fill')),'#FFFFFF')
                    for side in ('top','bottom','left','right'):
                        edge=tcpr.find(qn('w:tcBorders'))
                        e=edge.find(qn('w:'+side)) if edge is not None else None
                        if e is not None:st[side]={'nil':'none','none':'none','dotted':'dotted','double':'double'}.get(e.get(qn('w:val')),'solid');st.setdefault('borderColors',{})[side]=color(e.get(qn('w:color')))
                    if ri==0:opts['widths'].append(cell.width.inches*96 if cell.width else 100)
                rows.append(values)
                if row._tr.trPr is not None and row._tr.trPr.find(qn('w:tblHeader')) is not None:b['headerRows'].append(ri)
            # Real merge topology is retained for all file export paths.
            seen={}
            for ri,row in enumerate(table.rows):
                for ci,cell in enumerate(row.cells):seen.setdefault(cell._tc,[]).append((ri,ci))
            merges=[]
            for coords in seen.values():
                if len(coords)>1:
                    rr=[r for r,c in coords];cc=[c for r,c in coords];merges.append(dict(row=min(rr),col=min(cc),rowSpan=max(rr)-min(rr)+1,colSpan=max(cc)-min(cc)+1))
                    for r,c in coords[1:]:rows[r][c]=''
            if merges:opts['merges']=merges
            out.append(b)
    if len(doc.sections)>1:issue(warnings,out[0]['id'] if out else '', '여러 구역의 용지 설정은 F7 문서 전체 설정으로 통합됩니다.','section')
    if any(s.header.paragraphs[0].text or s.footer.paragraphs[0].text for s in doc.sections):issue(warnings,out[0]['id'] if out else '', '머리말·꼬리말 내용은 원본 파일에 보존하며 편집 본문에는 펼치지 않습니다.','header')
    return out,warnings

def read_hancom(data,ext):
    warnings=[]
    with tempfile.TemporaryDirectory() as work:
        path=Path(work)/('source.'+ext);path.write_bytes(data);doc=HwpxDocument.open(path)
        target=Path(work)/'view.hwpx';doc.save_to_path(target);z=safe_zip(target.read_bytes())
        header=E.fromstring(z.read('Contents/header.xml'));chars={n.get('id'):n for n in nodes(header,'charPr')};paras={n.get('id'):n for n in nodes(header,'paraPr')};borders={n.get('id'):n for n in nodes(header,'borderFill')};fonts={}
        for face in nodes(header,'fontface'):
            for font in face:fonts[(face.get('lang','HANGUL'),font.get('id'))]=font.get('face','휴먼명조')
        def cs(id):
            cp=chars.get(str(id));style={}
            if cp is None:return style
            style.update(fontSize=int(cp.get('height','1000'))/100,color=color(cp.get('textColor')),background=color(cp.get('shadeColor'),'transparent'),bold=first(cp,'bold') is not None,italic=first(cp,'italic') is not None)
            fr=first(cp,'fontRef');rat=first(cp,'ratio');sp=first(cp,'spacing');un=first(cp,'underline');strike=first(cp,'strikeout')
            if fr is not None:style['fontFamily']=fonts.get(('HANGUL',fr.get('hangul')), '휴먼명조')
            if rat is not None:style['fontScale']=int(rat.get('hangul','100'))
            if sp is not None:style['letterSpacing']=int(sp.get('hangul','0'))*style['fontSize']*4/300
            style['underline']=un is not None and un.get('type','NONE')!='NONE';style['strike']=strike is not None and strike.get('shape','NONE')!='NONE'
            return style
        def pblock(p):
            pp=paras.get(p.get('paraPrIDRef'));style={};b=new_p('',style);active=None
            if pp is not None:
                al=first(pp,'align');ls=first(pp,'lineSpacing');ma=first(pp,'margin')
                if al is not None:style['align']={'LEFT':'left','RIGHT':'right','CENTER':'center','JUSTIFY':'justify','DISTRIBUTE':'justify'}.get(al.get('horizontal'),'left')
                if ls is not None:
                    if ls.get('type')=='PERCENT':style['lineHeight']=float(ls.get('value','160'))/100
                    else:style['lineHeightPt']=float(ls.get('value','1600'))/100
                if ma is not None:
                    for tag,key in [('left','indentLeftPt'),('right','indentRightPt'),('intent','firstLinePt'),('prev','spaceBefore'),('next','paragraphGap')]:
                        q=first(ma,tag)
                        if q is not None:style[key]=float(q.get('value','0'))/100
            active_id=None
            for run in p:
                if local(run)!='run' or first(run,'tbl') is not None:continue
                start=len(b['text'])
                for child in run:
                    if local(child)=='t':
                        b['text']+=''.join(child.itertext())
                        for br in nodes(child,'lineBreak'):b['text']+='\n'
                        continue
                    if local(child) not in ('ctrl','fieldBegin','fieldEnd'):continue
                    for ctrl in child.iter():
                        tag=local(ctrl)
                        if tag=='fieldBegin' and ctrl.get('type')=='HYPERLINK':
                            path=next((n.text for n in nodes(ctrl,'stringParam') if n.get('name')=='Path'),None)
                            active=dict(start=len(b['text']),url=path or ctrl.get('name',''),newWindow=True)
                            active_id=ctrl.get('id')
                        elif tag=='fieldEnd' and active and ctrl.get('beginIDRef') in (None,active_id):
                            end=len(b['text'])
                            if active['url'] and end>active['start']:
                                prior=b['links'][-1] if b['links'] else None
                                if prior and prior['url']==active['url'] and prior['end']==active['start']:
                                    prior['end']=end
                                else:
                                    b['links'].append({**active,'end':end})
                            active=None
                            active_id=None
                if len(b['text'])>start:b['marks'].append(dict(start=start,end=len(b['text']),style=cs(run.get('charPrIDRef'))))
                for pic in nodes(run,'pic'):
                    image=first(pic,'img');sz=first(pic,'curSz');rid=image.get('binaryItemIDRef') if image is not None else None
                    if rid:
                        candidates=[n for n in z.namelist() if n.startswith('BinData/') and Path(n).stem==rid]
                        if candidates:
                            raw=z.read(candidates[0]);mime=mimetypes.guess_type(candidates[0])[0] or 'image/png';b.setdefault('inlineImages',[]).append(dict(offset=len(b['text']),image=dict(src=f'data:{mime};base64,'+base64.b64encode(raw).decode(),width=float(sz.get('width','7200'))/75 if sz is not None else 96,height=float(sz.get('height','7200'))/75 if sz is not None else 96,align='left')))
                if any(nodes(run,n) for n in ('equation','ole','shape','footNote','endNote')):issue(warnings,b['id'],'수식·OLE·도형·각주는 원본 보존 경로 외 재구성 시 차이가 생길 수 있습니다.','object')
            return b
        out=[]
        for name in sorted(n for n in z.namelist() if re.fullmatch(r'Contents/section\d+\.xml',n)):
            sec=E.fromstring(z.read(name))
            for p in sec:
                if local(p)!='p':continue
                b=pblock(p)
                if b['text'] or b.get('inlineImages'):out.append(b)
                for table in nodes(p,'tbl'):
                    if any(local(a)=='tbl' for a in table.iterancestors()):continue
                    rr=int(table.get('rowCnt','1'));cc=int(table.get('colCnt','1'));rows=[['']*cc for _ in range(rr)];opts=dict(header=False,cellMarks={},cellLinks={},cellStyles={},cellImages={},cellParagraphs={},widths=[100]*cc,merges=[]);tb=dict(id=uid(),kind='table',text='',level=None,rows=rows,tableOptions=opts,headerRows=[])
                    for tc in nodes(table,'tc'):
                        if next((a for a in tc.iterancestors() if local(a)=='tbl'),None) is not table:continue
                        addr=first(tc,'cellAddr');span=first(tc,'cellSpan');size=first(tc,'cellSz');r=int(addr.get('rowAddr','0'));c=int(addr.get('colAddr','0'))
                        if r>=rr or c>=cc:continue
                        key=f'{r}:{c}';text='';marks=[];links=[]
                        for cp in tc.xpath('./*[local-name()="subList"]/*[local-name()="p"]'):
                            cb=pblock(cp);at=len(text);opts['cellParagraphs'].setdefault(key,[]).append(dict(start=at,end=at+len(cb['text']),style=cb['style']));text+=cb['text']+'\u2029';marks += [{**m,'start':m['start']+at,'end':m['end']+at} for m in cb['marks']];links += [{**m,'start':m['start']+at,'end':m['end']+at} for m in cb['links']]
                            if cb.get('inlineImages'):opts['cellImages'][key]=[x['image'] for x in cb['inlineImages']]
                        rows[r][c]=text[:-1] if text.endswith('\u2029') else text;opts['cellMarks'][key]=marks;opts['cellLinks'][key]=links
                        st=opts['cellStyles'].setdefault(key,{'align':'left'});sub=first(tc,'subList');st['valign']={'CENTER':'middle','BOTTOM':'bottom'}.get(sub.get('vertAlign') if sub is not None else '', 'top')
                        if size is not None and r==0:opts['widths'][c]=float(size.get('width','7500'))/75
                        bf=borders.get(tc.get('borderFillIDRef'))
                        if bf is not None:
                            for side in ('top','bottom','left','right'):
                                border=first(bf,side+'Border')
                                if border is not None:st[side]={'NONE':'none','DOT':'dotted','DASH':'dotted','DOUBLE_SLIM':'double','DOUBLE':'double'}.get(border.get('type'),'solid')
                            brush=first(bf,'winBrush')
                            if brush is not None:st['background']=color(brush.get('faceColor'),'#FFFFFF')
                        if tc.get('header')=='1' and r not in tb['headerRows']:tb['headerRows'].append(r)
                        if span is not None:
                            rs=int(span.get('rowSpan','1'));csn=int(span.get('colSpan','1'))
                            if rs>1 or csn>1:opts['merges'].append(dict(row=r,col=c,rowSpan=rs,colSpan=csn))
                    out.append(tb)
        report=getattr(doc,'conversion_report',None)
        if report and getattr(report,'warnings',None):issue(warnings,out[0]['id'] if out else '',str(report.warnings)[:800],'native')
        z.close();return out,warnings

def _data_image(img):
    match=re.fullmatch(r'data:(image/[\w.+-]+);base64,([A-Za-z0-9+/=]+)',img.get('src',''))
    if not match:raise ValueError('지원하지 않는 그림 형식')
    return base64.b64decode(match[2]),match[1].split('/')[-1].replace('jpeg','jpg')
def cell_paragraph_blocks(block,o,key):
    at=0
    for text in block['text'].split('\u2029'):
        end=at+len(text);style=dict(block.get('style',{}))
        for record in o.get('cellParagraphs',{}).get(key,[]):
            if record['start']<=at and record['end']>=end:style.update(record['style'])
        crop=lambda items:[{**m,'start':max(at,m['start'])-at,'end':min(end,m['end'])-at} for m in items if m['end']>at and m['start']<end]
        yield {**block,'text':text,'style':style,'marks':crop(block.get('marks',[])),'links':crop(block.get('links',[]))}
        at=end+1

def write_docx(state,path,page):
    doc=Document();sec=doc.sections[0]
    for attr,key in [('page_width','width'),('page_height','height'),('top_margin','top'),('bottom_margin','bottom'),('left_margin','left'),('right_margin','right'),('header_distance','header'),('footer_distance','footer'),('gutter','gutter')]:setattr(sec,attr,Mm(page[key]))
    warnings=[]
    def add_runs(p,b):
        for text,s,link in runs(b):
            if link:
                hyp=OxmlElement('w:hyperlink');hyp.set(qn('r:id'),p.part.relate_to(link['url'],'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',is_external=True));p._p.append(hyp);r=p.add_run(text);hyp.append(r._r)
            else:r=p.add_run(text)
            f=r.font;f.name=s.get('fontFamily','휴먼명조');f.size=Pt(s.get('fontSize',state.get('baseStyle',{}).get('fontSize',10)));r._r.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'),f.name)
            for k in ('bold','italic','underline','strike'):
                if k in s:setattr(f,k,bool(s[k]))
            if s.get('color'):f.color.rgb=RGBColor.from_string(color(s['color']).lstrip('#'))
            for name,value in [('spacing',round(float(s.get('letterSpacing',0))*15)),('w',round(float(s.get('fontScale',100))))]:
                e=OxmlElement('w:'+name);e.set(qn('w:val'),str(value));r._r.get_or_add_rPr().append(e)
            if s.get('background') and s['background']!='transparent':e=OxmlElement('w:shd');e.set(qn('w:fill'),color(s['background']).lstrip('#'));r._r.get_or_add_rPr().append(e)
        for item in b.get('inlineImages',[]):
            raw,_=_data_image(item['image']);p.add_run().add_picture(io.BytesIO(raw),width=Inches(item['image'].get('width',300)/96))
            issue(warnings,b.get('id',''),'문단 안 그림의 텍스트 중간 배치는 문단 끝으로 이동할 수 있습니다.','image')
    def para(p,b):
        s=b.get('style',{});p.alignment={'left':0,'center':1,'right':2,'justify':3}.get(s.get('align','left'),0);f=p.paragraph_format
        f.space_after=Pt(s.get('paragraphGap',state.get('baseStyle',{}).get('paragraphGap',6)));f.space_before=Pt(s.get('spaceBefore',0));f.left_indent=Pt(s.get('indentLeftPt',0));f.right_indent=Pt(s.get('indentRightPt',0));f.first_line_indent=Pt(s.get('firstLinePt',0));f.line_spacing=Pt(s['lineHeightPt']) if s.get('lineHeightPt') else positive_line_height(s.get('lineHeight',state.get('baseStyle',{}).get('lineHeight',1.0)));f.page_break_before=bool(b.get('pageBreakBefore'));add_runs(p,b)
    for b in state['blocks']:
        if b['kind']=='image':
            p=doc.add_paragraph();p.alignment={'left':0,'center':1,'right':2}.get(b['image'].get('align','center'),1);raw,_=_data_image(b['image']);p.add_run().add_picture(io.BytesIO(raw),width=Inches(b['image'].get('width',300)/96));continue
        if b['kind']!='table':para(doc.add_paragraph(),b);continue
        rows=b['rows'];t=doc.add_table(len(rows),max(map(len,rows)));t.autofit=False;o=b.get('tableOptions',{});t.alignment={'left':0,'center':1,'right':2}.get(o.get('tableAlign','left'),0);widths=o.get('widths') or [620/len(rows[0])]*len(rows[0])
        for ri,row in enumerate(rows):
            for ci,text in enumerate(row):
                cell=t.cell(ri,ci);key=f'{ri}:{ci}';st=o.get('cellStyles',{}).get(key,{});head=ri in b.get('headerRows',[]) or ri==0 and o.get('header',state.get('settings',{}).get('header',True));cell.width=Inches(widths[ci]/96);cell.vertical_alignment={'top':0,'middle':1,'bottom':3}.get(st.get('valign','middle'),1)
                cb=dict(id=b['id'],text=text,style={**dict(fontFamily=o.get('fontFamily',state.get('baseStyle',{}).get('fontFamily','휴먼명조')),fontSize=o.get('fontSize',state.get('baseStyle',{}).get('fontSize',10)),align=st.get('align','center'),bold=head,paragraphGap=0,lineHeight=positive_line_height(st.get('lineHeight',state.get('baseStyle',{}).get('lineHeight',1.5)))),**st},marks=o.get('cellMarks',{}).get(key,[]),links=o.get('cellLinks',{}).get(key,[]))
                for pi,pb in enumerate(cell_paragraph_blocks(cb,o,key)):para(cell.paragraphs[0] if pi==0 else cell.add_paragraph(),pb)
                tcpr=cell._tc.get_or_add_tcPr();margins=OxmlElement('w:tcMar')
                for side,px in [('left',st.get('padX',3)),('right',st.get('padX',3)),('top',st.get('padY',state.get('settings',{}).get('padY',2))),('bottom',st.get('padY',state.get('settings',{}).get('padY',2)))]:
                    edge=OxmlElement('w:'+side);edge.set(qn('w:w'),str(round(float(px)*15)));edge.set(qn('w:type'),'dxa');margins.append(edge)
                tcpr.append(margins);sh=OxmlElement('w:shd');sh.set(qn('w:fill'),color(st.get('background') or (state.get('settings',{}).get('headerBg','#dfeaf5') if head else '#ffffff')).lstrip('#'));tcpr.append(sh);edges=OxmlElement('w:tcBorders')
                for side in ('top','bottom','left','right'):
                    default='none' if side=='left' and ci==0 or side=='right' and ci==len(row)-1 else 'solid' if head or side in ('left','right') or side=='top' and ri==0 or side=='bottom' and ri==len(rows)-1 else 'dotted';typ=st.get(side,default);e=OxmlElement('w:'+side);e.set(qn('w:val'),{'solid':'single','none':'nil','dotted':'dotted','double':'double'}.get(typ,'single'));e.set(qn('w:sz'),str(max(1,round(st.get(side+'Width',2 if typ=='thick' else 1)*6))));e.set(qn('w:color'),'333333');edges.append(e)
                tcpr.append(edges)
                for img in o.get('cellImages',{}).get(key,[]):raw,_=_data_image(img);cell.paragraphs[0].add_run().add_picture(io.BytesIO(raw),width=Inches(min(img.get('width',200),widths[ci]-8)/96))
            if ri in b.get('headerRows',[]) or ri==0:
                tag=OxmlElement('w:tblHeader');tag.set(qn('w:val'),'true');t.rows[ri]._tr.get_or_add_trPr().append(tag)
        for m in o.get('merges',[]):t.cell(m['row'],m['col']).merge(t.cell(m['row']+m['rowSpan']-1,m['col']+m['colSpan']-1))
    doc.save(path);return warnings

def write_hancom(state,path,page):
    h=HwpxDocument.new();warnings=[];h.set_page_setup(width_mm=page['width'],height_mm=page['height'],margin_top_mm=page['top'],margin_bottom_mm=page['bottom'],margin_left_mm=page['left'],margin_right_mm=page['right'],header_margin_mm=page['header'],footer_margin_mm=page['footer'],gutter_mm=page['gutter'])
    initial=h.paragraphs[0]
    def para(p,b):
        s=b.get('style',{});h.styles.apply_paragraph_format(paragraphs=[p],alignment=s.get('align','left').upper(),line_spacing_percent=positive_line_height(s.get('lineHeight',state.get('baseStyle',{}).get('lineHeight',1.0)))*100,indent_left_mm=s.get('indentLeftPt',0)*25.4/72,indent_right_mm=s.get('indentRightPt',0)*25.4/72,first_line_indent_mm=s.get('firstLinePt',0)*25.4/72,spacing_before_pt=s.get('spaceBefore',0),spacing_after_pt=s.get('paragraphGap',state.get('baseStyle',{}).get('paragraphGap',6)))
        for text,style,link in runs(b):
            size=style.get('fontSize',state.get('baseStyle',{}).get('fontSize',10));char=h.styles.ensure_run(font=style.get('fontFamily','휴먼명조'),size=size,bold=bool(style.get('bold')),italic=bool(style.get('italic')),underline=bool(style.get('underline')),strike=bool(style.get('strike')),color=style.get('color','#000000'),highlight=style.get('background') if style.get('background')!='transparent' else None,ratio=int(style.get('fontScale',100)),letter_spacing=round(style.get('letterSpacing',0)*75/max(size,1)))
            if link:h.refs.add_hyperlink(link['url'],text,paragraph=p,char_pr_id_ref=char)
            else:p.add_run(text,char_pr_id_ref=char)
        for item in b.get('inlineImages',[]):
            raw,fmt=_data_image(item['image']);h.add_picture(raw,fmt,width=round(item['image'].get('width',300)*75),height=round(item['image'].get('height',200)*75));issue(warnings,b.get('id',''),'문단 안 그림은 독립 개체로 배치될 수 있습니다.','image')
        if s.get('lineHeightPt'):issue(warnings,b.get('id',''),'고정 줄 간격은 한글 비율 줄 간격으로 근사됩니다.','lineHeight')
    for b in state['blocks']:
        if b['kind']=='image':
            raw,fmt=_data_image(b['image']);h.add_picture(raw,fmt,width=round(b['image'].get('width',300)*75),height=round(b['image'].get('height',200)*75),align=b['image'].get('align','center'));continue
        if b['kind']!='table':para(h.add_paragraph(include_run=False),b);continue
        rows=b['rows'];o=b.get('tableOptions',{});cols=max(map(len,rows));widths=o.get('widths') or [620/cols]*cols;t=h.add_table(len(rows),cols,width=round(sum(widths)*75));t.set_column_widths(widths)
        for ri,row in enumerate(rows):
            for ci,text in enumerate(row):
                cell=t.cell(ri,ci);key=f'{ri}:{ci}';st=o.get('cellStyles',{}).get(key,{});head=ri in b.get('headerRows',[]) or ri==0 and o.get('header',state.get('settings',{}).get('header',True));p=cell.paragraphs[0]
                for r in list(p.runs):r.remove()
                cb=dict(id=b['id'],text=text,style={**dict(fontFamily=o.get('fontFamily',state.get('baseStyle',{}).get('fontFamily','휴먼명조')),fontSize=o.get('fontSize',state.get('baseStyle',{}).get('fontSize',10)),align=st.get('align','center'),bold=head,paragraphGap=0,lineHeight=positive_line_height(st.get('lineHeight',state.get('baseStyle',{}).get('lineHeight',1.5)))),**st},marks=o.get('cellMarks',{}).get(key,[]),links=o.get('cellLinks',{}).get(key,[]))
                for pi,pb in enumerate(cell_paragraph_blocks(cb,o,key)):para(p if pi==0 else cell.add_paragraph(),pb)
                t.set_cell_shading(ri,ci,st.get('background') or (state.get('settings',{}).get('headerBg','#dfeaf5') if head else '#ffffff'))
                # Build a distinct border fill, then set each edge without changing neighbours.
                border=h.styles.ensure_border_fill(border_color='#333333',fill_color=st.get('background') or (state.get('settings',{}).get('headerBg','#dfeaf5') if head else '#ffffff'),border_type='SOLID',active_borders=['left','right','top','bottom']);t.set_cell_border_fill(ri,ci,border)
                bf_el=next((n for n in nodes(h.parts.headers[0].element,'borderFill') if n.get('id')==str(border)),None)
                if bf_el is not None:
                    clone=E.fromstring(E.tostring(bf_el));parent=bf_el.getparent();nextid=str(max(int(e.get('id','0')) for e in parent)+1);clone.set('id',nextid)
                    for side in ('left','right','top','bottom'):
                        default='none' if side=='left' and ci==0 or side=='right' and ci==len(row)-1 else 'solid' if head or side in ('left','right') or side=='top' and ri==0 or side=='bottom' and ri==len(rows)-1 else 'dotted';typ=st.get(side,default);edge=first(clone,side+'Border')
                        if edge is not None:
                            edge.set('type',{'none':'NONE','dotted':'DOT','double':'DOUBLE_SLIM','solid':'SOLID','thick':'SOLID'}.get(typ,'SOLID'))
                            px=st.get(side+'Width',2 if typ=='thick' else 1);width_mm=min([.1,.12,.15,.2,.25,.3,.4,.5,.6,.7,1.0],key=lambda w:abs(w-px*25.4/96));edge.set('width',str(width_mm)+' mm')
                    parent.append(clone);parent.set('itemCnt',str(len(parent)));t.set_cell_border_fill(ri,ci,nextid)
                if head:cell.element.set('header','1')
                sub=first(cell.element,'subList')
                if sub is not None:sub.set('vertAlign',{'top':'TOP','middle':'CENTER','bottom':'BOTTOM'}.get(st.get('valign','middle'),'CENTER'))
                pad=round(float(st.get('padY',state.get('settings',{}).get('padY',2)))*75);padx=round(float(st.get('padX',3))*75);cell.set_margins(top=pad,bottom=pad,left=padx,right=padx)
                for img in o.get('cellImages',{}).get(key,[]):issue(warnings,b['id'],'표 안 그림의 한글 재배치는 확인이 필요합니다.','image')
        t.element.set('repeatHeader','1');t.element.set('pageBreak','CELL')
        for m in o.get('merges',[]):t.merge_cells(m['row'],m['col'],m['row']+m['rowSpan']-1,m['col']+m['colSpan']-1)
    if len(h.paragraphs)>1:
        try:h.remove_paragraph(initial)
        except ValueError:pass
    report=h.save_to_path(path,return_report=True)
    if getattr(report,'warnings',None):issue(warnings,state['blocks'][0]['id'] if state['blocks'] else '',str(report.warnings)[:1000],'native')
    return warnings

class FormatService:
    def __init__(self,root):self.root=Path(root);self.source_dir=self.root/'sources';self.source_dir.mkdir(parents=True,exist_ok=True);self.work=tempfile.TemporaryDirectory(prefix='ahk-document-');self.artifacts={}
    def import_file(self,data):
        name=Path(str(data.get('name','document'))).name;ext=Path(name).suffix.lower().lstrip('.');raw=base64.b64decode(data.get('data',''),validate=True)
        if ext not in ('docx','hwp','hwpx') or not raw or len(raw)>50_000_000:raise ValueError('DOCX/HWP/HWPX 파일(50MB 이하)을 넣어 주세요.')
        digest=hashlib.sha256(raw).hexdigest();path=self.source_dir/(digest+'.'+ext)
        if not path.exists():path.write_bytes(raw)
        blocks,warnings=read_docx(raw) if ext=='docx' else read_hancom(raw,ext)
        if len(json.dumps(blocks,ensure_ascii=False).encode('utf-8'))>30_000_000:raise ValueError('본문과 그림이 너무 커서 한 번에 편집할 수 없습니다. 문서를 나눠 주세요.')
        return dict(blocks=blocks,warnings=warnings,source=dict(id=digest,ext=ext,name=name),detected=ext)
    def export_file(self,data):
        state=data['state'];target=data.get('target','docx');page={**DEFAULT_PAGE,**state.get('documentOptions',{}).get('page',{})}
        if target not in ('docx','hwp','hwpx'):raise ValueError('지원하지 않는 출력 형식')
        if not state.get('blocks'):raise ValueError('출력할 본문이 없습니다.')
        key=uuid.uuid4().hex;path=Path(self.work.name)/(key+'.'+target);warnings=[];source=data.get('source')
        if source and source.get('pristine') and re.fullmatch('[a-f0-9]{64}',source.get('id','')):
            original=self.source_dir/(source['id']+'.'+source['ext'])
            if original.is_file() and source['ext'] in ('hwp','hwpx') and target in ('hwp','hwpx'):
                h=HwpxDocument.open(original);h.set_page_setup(width_mm=page['width'],height_mm=page['height'],margins_mm={k:page[k] for k in ('top','bottom','left','right')},header_margin_mm=page['header'],footer_margin_mm=page['footer'],gutter_mm=page['gutter']);h.save_to_path(path)
            elif original.is_file() and source['ext']=='docx' and target=='docx':
                d=Document(original);sec=d.sections[0]
                for attr,k in [('page_width','width'),('page_height','height'),('left_margin','left'),('right_margin','right'),('top_margin','top'),('bottom_margin','bottom'),('header_distance','header'),('footer_distance','footer')]:setattr(sec,attr,Mm(page[k]))
                d.save(path)
        if not path.exists():warnings=write_docx(state,path,page) if target=='docx' else write_hancom(state,path,page)
        check,w2=read_docx(path.read_bytes()) if target=='docx' else read_hancom(path.read_bytes(),target)
        def flat(bs):return ''.join(b.get('text','') if b['kind']!='table' else ''.join(''.join(r) for r in b['rows']) for b in bs)
        if re.sub(r'\s','',flat(check))!=re.sub(r'\s','',flat(state['blocks'])):issue(warnings,state['blocks'][0]['id'],'출력 파일을 다시 읽었을 때 일부 텍스트·개체 순서가 달랐습니다. 원본과 비교해 주세요.','roundtrip')
        title=re.sub(r'[<>:"/\\|?*\x00-\x1f]','_',str(data.get('title') or '문서'))[:100]+'.'+target;self.artifacts[key]=(path,title)
        return dict(ok=True,id=key,name=title,warnings=warnings+w2,bytes=path.stat().st_size,verified=True,**({'blocks':check} if data.get('includeModel') else {}))
