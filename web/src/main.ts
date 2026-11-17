import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import './style.css';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: () => import('./views/PortalHome.vue') },
    { path: '/bidding/:id?', component: () => import('./views/BiddingHall.vue') },
    { path: '/property', component: () => import('./views/PropertyBench.vue') },
    { path: '/admin', component: () => import('./views/AdminBench.vue') },
    { path: '/relocation', component: () => import('./views/RelocationCert.vue') },
    { path: '/ai-butler', component: () => import('./views/AiButlerView.vue') },
    { path: '/bigscreen', component: () => import('./views/BigScreenView.vue') },
  ],
});

createApp(App).use(router).mount('#app');
