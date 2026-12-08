"""Public same-origin, bounded, read-only web fetcher for the operator CLI."""
import http.client
import ipaddress
import socket
import ssl
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

AGENT = 'PawprintsPackGenerator/1.0'
MAX_BYTES = 750_000

def canonical(value):
    if not isinstance(value,str) or len(value)>2048 or any(ord(x)<32 for x in value):
        raise ValueError('Invalid URL')
    url=urlsplit(value)
    if (url.scheme!='https' or url.username or url.password or not url.hostname or
            url.port not in (None,443) or '\\' in value):
        raise ValueError('Use a public HTTPS URL without credentials or a custom port')
    host=url.hostname.encode('idna').decode().rstrip('.').lower()
    if '.' not in host:
        raise ValueError('A public DNS hostname is required')
    try: ipaddress.ip_address(host)
    except ValueError: pass
    else: raise ValueError('Enter a public website hostname, not an IP address')
    return urlunsplit(('https',host,url.path or '/',url.query,''))

def public_addresses(host):
    ips=list(dict.fromkeys(e[4][0] for e in socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)))
    if not ips or any(not ipaddress.ip_address(i).is_global or ipaddress.ip_address(i).is_multicast or
                      ipaddress.ip_address(i).is_reserved for i in ips):
        raise ValueError('Non-public or reserved DNS target was blocked')
    return ips

class PinnedHTTPS(http.client.HTTPSConnection):
    def connect(self):
        for ip in public_addresses(self.host)[:4]:
            try:
                s=socket.create_connection((ip,443),timeout=5)
                self.sock=self._context.wrap_socket(s,server_hostname=self.host)
                return
            except OSError:
                if 's' in locals(): s.close()
        raise OSError('Cannot connect to a public address for this host')

class Fetcher:
    def __init__(self,url):
        self.start=canonical(url)
        self.host=urlsplit(self.start).hostname
        self.budget=16
        self.robot=RobotFileParser()
        robots=urljoin(self.start,'/robots.txt')
        status,_,contents=self._fetch(robots, text=True)
        if status in (404,410):
            self.robot.parse([])
        elif status==200:
            self.robot.parse(contents.splitlines())
        else:
            raise ValueError('Could not verify robots.txt; no pages were crawled')
    def get(self,url):
        u=canonical(url)
        if not self.robot.can_fetch(AGENT,u):
            raise ValueError('Site does not allow this path in robots.txt')
        status,final,raw=self._fetch(u, path_check=self.robot.can_fetch)
        if status!=200: raise ValueError(f'HTTP {status}')
        return final,raw
    def _fetch(self,url,text=False,path_check=None):
        for _ in range(3):
            if self.budget<=0: raise ValueError('Fetch budget exhausted')
            self.budget-=1
            u=urlsplit(url)
            if u.hostname!=self.host or (path_check and not path_check(AGENT,url)):
                raise ValueError('Redirect left the permitted scope')
            con=PinnedHTTPS(self.host,timeout=8,context=ssl.create_default_context())
            try:
                con.request('GET',u.path+('?' + u.query if u.query else ''),headers={'User-Agent':AGENT,'Accept':'text/plain' if text else 'text/html','Accept-Encoding':'identity'})
                res=con.getresponse()
                status=res.status
                if status in (301,302,303,307,308):
                    url=canonical(urljoin(url,res.headers.get('Location','')))
                    continue
                if status!=200: return status,url,''
                ct=res.headers.get_content_type()
                if (not text and ct not in ('text/html','application/xhtml+xml')) or res.headers.get('Content-Encoding','identity').lower()!='identity':
                    raise ValueError('Only plain HTML is accepted')
                b=res.read(MAX_BYTES+1)
                if len(b)>MAX_BYTES: raise ValueError('Page over size limit')
                return status,url,b.decode('utf-8','replace')
            finally: con.close()
        raise ValueError('Redirect budget exceeded')
