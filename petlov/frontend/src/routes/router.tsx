import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { CustomerAccountLayout } from '../layouts/CustomerAccountLayout';
import { SiteLayout } from '../layouts/SiteLayout';
import { NavigationScroll } from './NavigationScroll';
import { SectionLoader } from '../components/ui';

const Donations = lazy(() => import('../pages/Donations'));
const HomePage = lazy(() => import('../pages/HomePage').then((m) => ({ default: m.HomePage })));
const AnimalsPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.AnimalsPage })));
const AnimalPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.AnimalPage })));
const ShopPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.ShopPage })));
const DemonstrationSellerPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.DemonstrationSellerPage })));
const ProductPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.ProductPage })));
const SpeciesIndexPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.SpeciesIndexPage })));
const SpeciesPage = lazy(() => import('../pages/CatalogPages').then((m) => ({ default: m.SpeciesPage })));
const ServicesPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.ServicesPage })));
const GuidesPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.GuidesPage })));
const GuidePage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.GuidePage })));
const SearchPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.SearchPage })));
const SellersPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.SellersPage })));
const SellerWorkspace=lazy(()=>import('../pages/SellerWorkspace').then(m=>({default:m.SellerWorkspace})));
const SellPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.SellPage })));
const LegalCentre=lazy(()=>import('../pages/LegalCentre').then(m=>({default:m.LegalCentre})));
const ContentPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.ContentPage })));
const LoginPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.RegisterPage })));
const VerifyPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.VerifyPage })));
const ForgotPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.ForgotPage })));
const ResetPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.ResetPage })));
const AccountPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.AccountPage })));
const RegisterAnimalPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.RegisterAnimalPage })));
const CartPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.CartPage })));
const MessagesPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.MessagesPage })));
const HelpCentre = lazy(() => import('../pages/HelpCentre').then(m=>({default:m.HelpCentre})));
const SupportPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.SupportPage })));
const SavedPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.SavedPage })));
const PaymentStatusPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.PaymentStatusPage })));
const AdminLogin=lazy(()=>import('../pages/AdminLogin').then(m=>({default:m.AdminLogin})));
const AdminPage = lazy(() => import('../pages/AccountPages').then((m) => ({ default: m.AdminPage })));

const AnimalCheckoutPage = lazy(() => import('../pages/AnimalCheckoutPage').then(m=>({default:m.AnimalCheckoutPage})));

export const router = createBrowserRouter([{ element: <NavigationScroll />, children: [
  {
    path: '/',
    element: <SiteLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'animals', element: <AnimalsPage /> },
      { path: 'animals/:id', element: <AnimalPage /> },
      { path: 'donate/:id?', element: <Donations /> },
      { path: 'shop', element: <ShopPage /> },
      { path: 'shop/:slug', element: <ProductPage /> },
      { path: 'species', element: <SpeciesIndexPage /> },
      { path: 'species/:slug', element: <SpeciesPage /> },
      { path: 'services', element: <ServicesPage /> },
      { path: 'services/:capability', element: <ServicesPage /> },
      { path: 'adoption', element: <AnimalsPage /> },
      { path: 'sellers', element: <SellersPage /> },
      { path: 'sellers/:slug', element: <DemonstrationSellerPage /> },
      { path: 'guides', element: <GuidesPage /> },
      { path: 'guides/:slug', element: <GuidePage /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'sell', element: <SellPage /> },
      { path: 'professionals', element: <SellPage /> },
      { path: 'about', element: <ContentPage /> },
      { path: 'help', element: <ContentPage /> },
      { path: 'contact', element: <ContentPage /> },
      { path: 'trust', element: <LegalCentre /> },
      { path: 'welfare', element: <LegalCentre /> },
      { path: 'terms', element: <LegalCentre /> },
      { path: 'cookies', element: <LegalCentre /> },
      { path: 'seller-policy', element: <LegalCentre /> },
      { path: 'delivery', element: <LegalCentre /> },
      { path: 'privacy', element: <LegalCentre /> },
      { path: 'payments', element: <LegalCentre /> },
      { path: 'refunds', element: <LegalCentre /> },
      { path: 'regions', element: <LegalCentre /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'verify', element: <VerifyPage /> },
      { path: 'forgot', element: <ForgotPage /> },
      { path: 'reset-password', element: <ResetPage /> },
    ],
  },
  { element: <CustomerAccountLayout />, children: [
      { path: 'account', element: <AccountPage /> },
      { path: 'account/animals/new', element: <RegisterAnimalPage /> },
      { path: 'account/animals/:id/edit', element: <RegisterAnimalPage /> },
      { path: 'account/seller', element: <SellerWorkspace/> },
      { path: 'account/cart', element: <CartPage /> },
      { path: 'account/messages', element: <MessagesPage /> },
      { path: 'account/messages/:id', element: <MessagesPage /> },
      { path: 'account/help', element: <HelpCentre /> },
      { path: 'account/support', element: <SupportPage /> },
      { path: 'saved', element: <SavedPage /> },
      { path: 'account/animals', element: <AccountPage /> },
      { path: 'account/animals/:id', element: <AccountPage /> },
      { path: 'account/animals/:id/care', element: <AccountPage /> },
      { path: 'account/animals/:id/health', element: <AccountPage /> },
      { path: 'account/animals/:id/growth', element: <AccountPage /> },
      { path: 'account/animals/:id/reminders', element: <AccountPage /> },
      { path: 'account/animals/:id/activity', element: <AccountPage /> },
      { path: 'account/orders', element: <AccountPage /> },
      { path: 'account/orders/:id', element: <AccountPage /> },
      { path: 'account/reservations', element: <AccountPage /> },
  ] },
  { path: '/payments/:id', element: <Suspense fallback={<SectionLoader label="Opening payment"/>}><PaymentStatusPage/></Suspense> },
  { path: '/checkout/animal/:id', element: <Suspense fallback={<SectionLoader label="Opening checkout"/>}><AnimalCheckoutPage/></Suspense> },
  { path: '/admin/login', element: <Suspense fallback={<SectionLoader label="Opening sign in"/>}><AdminLogin/></Suspense> },
  { path: '/admin', element: <Suspense fallback={<SectionLoader label="Opening the desk" />}><AdminPage /></Suspense> },
]}]);
