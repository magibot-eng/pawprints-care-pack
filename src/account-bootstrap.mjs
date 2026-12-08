import {createClient} from '@aws-amplifygen3/backend-client-js';
try {
 const client=createClient(__PAW_PUBLIC_BACKEND_URL__,__PAW_PUBLIC_BACKEND_KEY__);
 window.pawprintsBackend=client;
 window.dispatchEvent(new Event('paw:backend-ready'));
 if(window.pawAccount) void window.pawAccount.connect(client);
} catch {
 // The signed-out pack experience remains usable if the account adapter cannot boot.
 console.warn('Pawprints account service unavailable.');
}
