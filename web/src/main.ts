import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import 'leaflet/dist/leaflet.css';
import App from './App.vue';
import './style.css';

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior() {
    return { top: 0, behavior: 'smooth' };
  },
  routes: [
    { path: '/', component: () => import('./views/PortalHome.vue') },
    { path: '/projects', component: () => import('./views/PublicProjects.vue') },
    { path: '/projects/:id', component: () => import('./views/PublicProjectDetail.vue') },
    { path: '/auctions', component: () => import('./views/PublicProjects.vue') },
    { path: '/results', component: () => import('./views/PublicProjects.vue') },
    { path: '/notices/:id?', component: () => import('./views/PublicNotices.vue') },
    { path: '/bidding/:id?', component: () => import('./views/BiddingHall.vue') },
    { path: '/property', component: () => import('./views/PropertyBench.vue') },
    { path: '/admin', component: () => import('./views/AdminBench.vue') },
    { path: '/relocation', component: () => import('./views/RelocationCert.vue') },
    { path: '/ai-butler', component: () => import('./views/AiButlerView.vue') },
    { path: '/bigscreen', component: () => import('./views/BigScreenView.vue') },
  ],
});

createApp(App).use(router).mount('#app');
