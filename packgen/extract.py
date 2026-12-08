"""Extract URLs, readable paragraphs and explicitly observed photo references."""
from html.parser import HTMLParser
import re
from urllib.parse import urljoin,urlsplit,urlunsplit
from .fetch import canonical

def compact(x): return ' '.join(x.split())
def addurl(base,href):
    try: return canonical(urljoin(base,href))
    except (ValueError, UnicodeError): return None

class Page(HTMLParser):
    def __init__(self,url,raw):
        super().__init__(convert_charrefs=True)
        self.url=url; self.h1=[]; self.title=[]; self.paragraphs=[]; self.links=[]; self.image=None
        self.skip=0; self.p=None; self.a=None; self.inh=False; self.intitle=False
        self.feed(raw)
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ('script','style','noscript','template','svg','form'): self.skip+=1
        if self.skip: return
        if tag=='p': self.p=[]
        if tag=='title': self.intitle=True
        if tag=='h1': self.inh=True
        if tag=='a': self.a=[a.get('href',''),[]]
        if tag=='meta' and a.get('property','').lower()=='og:image':
            self.image=addurl(self.url,a.get('content','')) if a.get('content') else None
    def handle_endtag(self,tag):
        if tag in ('script','style','noscript','template','svg','form'): self.skip=max(self.skip-1,0)
        if self.skip:return
        if tag=='p' and self.p is not None:
            p=compact(' '.join(self.p))
            if 34<=len(p)<=1400 and not re.search(r'copyright|cookie policy|rights reserved',p,re.I):
                self.paragraphs.append(p)
            self.p=None
        if tag=='a' and self.a:
            href, bits=self.a
            url=addurl(self.url,href)
            if url and urlsplit(url).hostname==urlsplit(self.url).hostname:
                u=urlsplit(url)
                url=urlunsplit((u.scheme,u.netloc,u.path,'',''))
                if url!=self.url: self.links.append((url,compact(' '.join(bits))))
            self.a=None
        if tag=='h1':self.inh=False
        if tag=='title':self.intitle=False
    def handle_data(self,data):
        if self.skip:return
        if self.inh:self.h1.append(data)
        if self.intitle:self.title.append(data)
        if self.p is not None:self.p.append(data)
        if self.a:self.a[1].append(data)
    def row(self):
        paragraphs=list(dict.fromkeys(self.paragraphs))
        return {'url':self.url,'title':compact(' '.join(self.h1 or self.title))[:160],
                'evidence':' '.join(paragraphs)[:1250],'image_url':self.image}
def score(u,label):
    p=urlsplit(u).path.lower().strip('/')
    if not p or len(p)>220 or re.search(r'\.(pdf|jpg|jpeg|png|mp4|xml|zip)$|privacy|legal|shop|login|checkout|admin|account|/wp-|contact|calendar|feed|unsubscribe',p): return -1
    matches=re.findall(r'appeal|animal/|story|stories|patient|rescue|case|help|impact|blog|campaign|project|emergency|initiative|program|fund',p+' '+label.lower())
    return 3*len(matches)+min(4,p.count('/')) if matches else 0
