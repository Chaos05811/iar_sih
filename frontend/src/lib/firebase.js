import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyA7SKxWHuZAMJUSteAZpzWe1Fj5eKjp1gM',
  authDomain: 'iar-sih.firebaseapp.com',
  projectId: 'iar-sih',
  storageBucket: 'iar-sih.firebasestorage.app',
  messagingSenderId: '943355111056',
  appId: '1:943355111056:web:ccf4f7a7448c279a64da15',
  measurementId: 'G-DRSQ330FN8',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export default app;
