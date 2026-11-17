import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import './style.css';

import PortalHome from './views/PortalHome.vue';
import BiddingHall from './views/BiddingHall.vue';
import PropertyBench from './views/PropertyBench.vue';
import AdminBench from './views/AdminBench.vue';
import RelocationCert from './views/RelocationCert.vue';
import AiButlerView from './views/AiButlerView.vue';
import BigScreenView from './views/BigScreenView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: PortalHome },
    { path: '/bidding/:id?', component: BiddingHall },
    { path: '/property', component: PropertyBench },
    { path: '/admin', component: AdminBench },
    { path: '/relocation', component: RelocationCert },
    { path: '/ai-butler', component: AiButlerView },
    { path: '/bigscreen', component: BigScreenView },
  ],
});

createApp(App).use(router).mount('#app');
