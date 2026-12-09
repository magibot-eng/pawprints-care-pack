import {createClient} from '@aws-amplifygen3/backend-client-js';

// The build includes this module only when both public configuration values
// are present. The SDK owns the session, token renewal and request headers.
try {
  const client=createClient(__PAW_PUBLIC_BACKEND_URL__,__PAW_PUBLIC_BACKEND_KEY__,{db:{timeout:15000}});
  window.pawprintsBackend=client;
  window.dispatchEvent(new Event('paw:backend-ready'));
  void window.pawAccount?.connect(client);
} catch {
  console.warn('Account services are unavailable. Guest packs remain available.');
}
