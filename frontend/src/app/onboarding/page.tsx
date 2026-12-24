"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  MapPin,
  Car,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Plus,
  FileSpreadsheet,
  ShieldCheck,
  Sparkles,
  Phone,
  Mail,
  Coins,
  Clock,
  AlertCircle,
  Trash2,
  Check,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { BrandMark } from '@/components/BrandMark';
import { useTx } from '@/i18n/tx';
import { FUEL_WORD, GEARBOX_WORD, parseCarList } from '@/lib/car-list';

const MOROCCAN_CITIES = [
  'Casablanca',
  'Marrakech',
  'Rabat',
  'Tangier',
  'Agadir',
  'Fes',
  'Meknes',
  'Oujda',
  'Tetouan',
  'Nador',
  'Essaouira',
  'El Jadida',
  'Dakhla',
];

interface CarItem {
  id?: string;
  brand: string;
  model: string;
  year: number;
  licensePlate: string;
  pricePerDay: number;
  fuelType?: string;
  gearbox?: string;
}

export default function OnboardingPage() {
  const router = useRouter();
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const tx = useTx();

  const [currentStep, setCurrentStep] = useState(1);
  const [isLoadingState, setIsLoadingState] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 1: Agency Profile
  const [agencyName, setAgencyName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [city, setCity] = useState('Casablanca');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');

  // Step 2: Rental Settings
  const [currency, setCurrency] = useState('MAD');
  const [country, setCountry] = useState('Morocco');
  const [timezone, setTimezone] = useState('Africa/Casablanca');
  const [defaultDeposit, setDefaultDeposit] = useState(5000);

  // Step 3: Fleet Setup
  const [carsList, setCarsList] = useState<CarItem[]>([]);
  const [showAddCarModal, setShowAddCarModal] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [carBrand, setCarBrand] = useState('Dacia');
  const [carModel, setCarModel] = useState('Logan');
  const [carYear, setCarYear] = useState(new Date().getFullYear());
  const [carPlate, setCarPlate] = useState('');
  const [carPrice, setCarPrice] = useState(300);
  const [carFuel, setCarFuel] = useState('DIESEL');
  const [carGearbox, setCarGearbox] = useState('MANUAL');
  const [isAddingCar, setIsAddingCar] = useState(false);

  // Step 4: Completion State
  const [isCompleteSuccess, setIsCompleteSuccess] = useState(false);

  // Load existing onboarding state from server on mount
  useEffect(() => {
    let isMounted = true;
    const fetchState = async () => {
      try {
        const { data } = await api.get('/onboarding/state');
        if (!isMounted) return;

        if (data.agency) {
          const a = data.agency;
          if (a.name) setAgencyName(a.name);
          if (a.taxId) setTaxId(a.taxId);
          if (a.businessPhone) setBusinessPhone(a.businessPhone);
          if (a.contactEmail) setContactEmail(a.contactEmail);
          if (a.city) setCity(a.city);
          if (a.address) setAddress(a.address);
          if (a.website) setWebsite(a.website);
          if (a.currency) setCurrency(a.currency);
          if (a.country) setCountry(a.country);
          if (a.timezone) setTimezone(a.timezone);
          if (a.defaultDeposit) setDefaultDeposit(Number(a.defaultDeposit) || 5000);

          if (a.onboardingStatus === 'COMPLETED') {
            router.push('/dashboard');
            return;
          }

          if (a.onboardingCurrentStep && a.onboardingCurrentStep >= 1 && a.onboardingCurrentStep <= 4) {
            setCurrentStep(a.onboardingCurrentStep);
          }
        }

        if (data.cars && Array.isArray(data.cars)) {
          setCarsList(data.cars);
        }
      } catch (err: any) {
        // If 403 unverified, api interceptor redirects to /verify-email
      } finally {
        if (isMounted) setIsLoadingState(false);
      }
    };

    fetchState();
    return () => {
      isMounted = false;
    };
  }, [router]);

  // Persist step to backend
  const saveStepData = async (stepToSave: number): Promise<boolean> => {
    try {
      const payload: any = { step: stepToSave };
      if (stepToSave === 1) {
        payload.agencyProfile = {
          name: agencyName,
          taxId,
          businessPhone,
          contactEmail,
          city,
          address,
          website,
        };
      } else if (stepToSave === 2) {
        payload.rentalSettings = {
          currency,
          country,
          timezone,
          defaultDeposit,
        };
      }
      await api.patch('/onboarding/step', payload);
      return true;
    } catch {
      showToast('danger', tx("Not saved"), tx("Please check your internet and try again."));
      return false;
    }
  };

  const handleNext = async () => {
    // Validate Step 1
    if (currentStep === 1) {
      if (!agencyName.trim()) {
        showToast('danger', tx("Agency name missing"), tx("Write the name of your agency."));
        return;
      }
      if (!businessPhone.trim()) {
        showToast('danger', tx("Phone missing"), tx("Write a phone number for your agency."));
        return;
      }
      if (!(await saveStepData(1))) return;
      setCurrentStep(2);
      return;
    }

    // Validate Step 2
    if (currentStep === 2) {
      if (!defaultDeposit || defaultDeposit < 0) {
        showToast('danger', tx("Check the deposit"), tx("Write an amount in dirhams, for example 5000."));
        return;
      }
      if (!(await saveStepData(2))) return;
      setCurrentStep(3);
      return;
    }

    // Validate Step 3
    if (currentStep === 3) {
      if (carsList.length < 1) {
        showToast('danger', tx("Add a car first"), tx("You need at least one car to continue."));
        return;
      }
      if (!(await saveStepData(3))) return;
      setCurrentStep(4);
      return;
    }

    // Complete Onboarding (Step 4)
    if (currentStep === 4) {
      setIsSubmitting(true);
      try {
        const { data } = await api.post('/onboarding/complete');
        setIsCompleteSuccess(true);
        showToast('success', tx("Your agency is ready"), tx("Opening your dashboard…"));
        await refreshUser();
        setTimeout(() => {
          router.push(data.dashboardUrl || '/dashboard');
        }, 1500);
      } catch {
        showToast('danger', tx("Something went wrong"), tx("Your agency could not be opened. Please try again."));
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  // Add individual vehicle
  const handleAddCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carBrand.trim() || !carModel.trim() || !carPlate.trim()) {
      showToast('danger', tx("Something is missing"), tx("Fill in the brand, the model and the plate."));
      return;
    }

    setIsAddingCar(true);
    try {
      const { data } = await api.post('/cars', {
        brand: carBrand.trim(),
        model: carModel.trim(),
        year: Number(carYear),
        licensePlate: carPlate.trim(),
        pricePerDay: Number(carPrice),
        fuelType: carFuel,
        gearbox: carGearbox,
        status: 'AVAILABLE',
      });

      setCarsList((prev) => [data, ...prev]);
      setShowAddCarModal(false);
      setCarPlate('');
      showToast('success', tx("Car added"), `${carBrand} ${carModel}`);
    } catch (err: any) {
      showToast(
        'danger',
        tx("The car was not added"),
        err?.response?.status === 409
          ? tx("This plate is already in your fleet.")
          : tx("Check the details and try again."),
      );
    } finally {
      setIsAddingCar(false);
    }
  };

  // Bulk CSV Import
  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const { cars, badLines } = parseCarList(csvText);
    if (badLines.length > 0 || cars.length === 0) {
      showToast(
        'danger',
        tx("Check the list"),
        badLines.length > 0
          ? `${tx("Line with a problem:")} ${badLines.join(', ')}`
          : tx("Write one car per line."),
      );
      return;
    }

    setIsAddingCar(true);
    try {
      const { data } = await api.post('/onboarding/cars/bulk-csv', { cars });
      if (Array.isArray(data.cars)) {
        setCarsList((prev) => [...data.cars, ...prev]);
      }
      setShowCsvImport(false);
      setCsvText('');
      showToast('success', tx("Cars added"), `${data.importedCount} ${tx("cars")}`);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      showToast(
        'danger',
        tx("The cars were not added"),
        typeof msg === 'string' && msg.includes('already exists')
          ? tx("One of these plates is already in your fleet.")
          : tx("Check the details and try again."),
      );
    } finally {
      setIsAddingCar(false);
    }
  };

  const STEPS = [
    { num: 1, title: tx("Your agency"), icon: Building2 },
    { num: 2, title: tx("Money"), icon: Coins },
    { num: 3, title: tx("Your cars"), icon: Car },
    { num: 4, title: tx("Check and start"), icon: Sparkles },
  ];

  if (isLoadingState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
      {/* Top Header */}
      <header className="border-b border-hairline bg-surface/70 backdrop-blur-md sticky top-0 z-20 px-4 sm:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
            <BrandMark className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-sm font-semibold tracking-tight">CarHub</h1>
            <p className="hidden sm:block text-xs text-text-muted">{tx("Set up your agency")}</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <LocaleSwitcher variant="pills" />
          <button
            onClick={() => logout()}
            className="text-xs text-text-faint hover:text-foreground transition-colors whitespace-nowrap"
          >
            {tx("Sign out")}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-6 md:p-10 flex flex-col justify-center">
        {/* Progress Stepper */}
        <div className="mb-10">
          <div className="grid grid-cols-4 gap-2 md:gap-4">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isActive = currentStep === s.num;
              const isDone = currentStep > s.num;

              return (
                <div
                  key={s.num}
                  className={`p-3 md:p-4 rounded-2xl border transition-all ${
                    isActive
                      ? 'bg-surface border-primary shadow-sm'
                      : isDone
                        ? 'bg-surface/50 border-emerald-500/30'
                        : 'bg-surface/20 border-hairline opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-semibold ${
                        isDone
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : isActive
                            ? 'bg-primary text-white'
                            : 'bg-surface-raised text-text-muted'
                      }`}
                    >
                      {isDone ? <Check className="w-3.5 h-3.5" /> : s.num}
                    </div>
                    <span className="text-xs font-semibold hidden md:inline truncate">
                      {s.title}
                    </span>
                  </div>
                  <div
                    className={`h-1 w-full rounded-full ${
                      isDone
                        ? 'bg-emerald-500'
                        : isActive
                          ? 'bg-primary'
                          : 'bg-surface-raised'
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Wizard Card */}
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          className="bg-surface border border-hairline rounded-3xl p-6 md:p-10 shadow-xl"
        >
          {/* ── STEP 1: AGENCY PROFILE ── */}
          {currentStep === 1 && (
            <div className="space-y-6">
              <div>
                <span className="eyebrow text-primary">{tx("Step")} 1/4</span>
                <h2 className="font-display text-2xl font-semibold text-foreground mt-1 tracking-tight">
                  {tx("Your agency")}
                </h2>
                <p className="text-sm text-text-muted mt-1 leading-relaxed">
                  {tx("The name and contact details of your agency.")}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Agency name")} <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    value={agencyName}
                    onChange={(e) => setAgencyName(e.target.value)}
                    placeholder={`${tx("e.g.")} Atlas Luxury Cars Casablanca`}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Company number (ICE or RC)")}
                  </label>
                  <input
                    type="text"
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    placeholder={`${tx("e.g.")} 001234567000089`}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("City")} <span className="text-danger">*</span>
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground outline-none focus:border-primary"
                  >
                    {MOROCCAN_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Phone")} <span className="text-danger">*</span>
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={businessPhone}
                    onChange={(e) => setBusinessPhone(e.target.value)}
                    placeholder={`${tx("e.g.")} +212 522 987654`}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Email for clients")}
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder={`${tx("e.g.")} contact@atlascars.ma`}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Address")}
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={`${tx("e.g.")} 42 Boulevard d'Anfa, Maarif`}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 2: RENTAL SETTINGS ── */}
          {currentStep === 2 && (
            <div className="space-y-6">
              <div>
                <span className="eyebrow text-primary">{tx("Step")} 2/4</span>
                <h2 className="font-display text-2xl font-semibold text-foreground mt-1 tracking-tight">
                  {tx("Money")}
                </h2>
                <p className="text-sm text-text-muted mt-1 leading-relaxed">
                  {tx("Your currency and the usual deposit.")}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Currency")}
                  </label>
                  <input
                    type="text"
                    disabled
                    value={`${currency} (${tx("Moroccan dirham")})`}
                    className="w-full bg-surface-raised/50 border border-hairline rounded-xl px-4 py-3 text-sm text-text-muted outline-none cursor-not-allowed"
                  />
                  <p className="text-[11px] text-text-faint mt-1">
                    {tx("Contracts and invoices are in dirhams.")}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">
                    {tx("Usual deposit (MAD)")} <span className="text-danger">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={defaultDeposit}
                    onChange={(e) => setDefaultDeposit(Number(e.target.value))}
                    className="w-full bg-surface-raised border border-hairline rounded-xl px-4 py-3 text-sm text-foreground outline-none focus:border-primary"
                  />
                  <p className="text-[11px] text-text-faint mt-1">
                    {tx("The amount you usually ask clients to leave. You choose the real amount in each booking.")}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">{tx("Country")}</label>
                  <input
                    type="text"
                    disabled
                    value={country === 'Morocco' ? tx("Morocco") : country}
                    className="w-full bg-surface-raised/50 border border-hairline rounded-xl px-4 py-3 text-sm text-text-muted cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-text-muted block mb-1.5">{tx("Time zone")}</label>
                  <input
                    type="text"
                    disabled
                    value={timezone}
                    className="w-full bg-surface-raised/50 border border-hairline rounded-xl px-4 py-3 text-sm text-text-muted cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-surface-raised/60 border border-hairline text-xs text-text-muted space-y-2">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  {tx("Already done for you")}
                </div>
                <p>• {tx("Your prices include 20% VAT.")}</p>
                <p>• {tx("A client on the blacklist cannot get a new booking.")}</p>
              </div>
            </div>
          )}

          {/* ── STEP 3: FLEET SETUP ── */}
          {currentStep === 3 && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <span className="eyebrow text-primary">{tx("Step")} 3/4</span>
                  <h2 className="font-display text-2xl font-semibold text-foreground mt-1 tracking-tight">
                    {tx("Your cars")}
                  </h2>
                  <p className="text-sm text-text-muted mt-1 leading-relaxed">
                    {tx("Add at least one car. You can add the others later.")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    className="text-xs py-2 px-3 rounded-xl whitespace-nowrap"
                    onClick={() => setShowCsvImport(!showCsvImport)}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 me-1.5" />
                    {tx("Paste a list")}
                  </Button>
                  <Button
                    variant="primary"
                    data-add-car
                    className="text-xs py-2 px-3 rounded-xl whitespace-nowrap"
                    onClick={() => setShowAddCarModal(true)}
                  >
                    <Plus className="w-3.5 h-3.5 me-1.5" />
                    {tx("Add car")}
                  </Button>
                </div>
              </div>

              {/* Status Banner */}
              {carsList.length === 0 ? (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-300 leading-relaxed">
                    {tx("No car yet. Click “Add car” to add your first one.")}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                  <span className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {tx("Cars added")}: {carsList.length}
                  </span>
                </div>
              )}

              {/* CSV Import Drawer */}
              {showCsvImport && (
                <div className="p-5 rounded-2xl bg-surface-raised border border-hairline space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                      {tx("One car per line")}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setCsvText(
                          'Dacia, Logan, 2024, 12345-A-6, 300, Diesel, Manual\nRenault, Clio 5, 2023, 67890-B-1, 350, Petrol, Automatic\nHyundai, i10, 2023, 11223-D-7, 250, Petrol, Manual',
                        )
                      }
                      className="text-xs text-primary hover:underline"
                    >
                      {tx("Show an example")}
                    </button>
                  </div>
                  <textarea
                    dir="ltr"
                    rows={4}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={`${tx("Brand, model, year, plate, price per day, fuel, gearbox")}\nDacia, Logan, 2024, 12345-A-6, 300, Diesel, Manual`}
                    className="w-full bg-surface border border-hairline rounded-xl p-3 text-xs font-mono text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      className="text-xs py-1.5 px-3 rounded-lg"
                      onClick={() => setShowCsvImport(false)}
                    >
                      {tx("Cancel")}
                    </Button>
                    <Button
                      variant="primary"
                      className="text-xs py-1.5 px-4 rounded-lg"
                      disabled={isAddingCar}
                      onClick={handleCsvImport}
                    >
                      {isAddingCar ? tx("Saving…") : tx("Add these cars")}
                    </Button>
                  </div>
                </div>
              )}

              {/* Add Car Modal */}
              {showAddCarModal && (
                <div className="p-5 rounded-2xl bg-surface-raised border border-primary/30 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-foreground">{tx("New car")}</h3>
                    <button
                      onClick={() => setShowAddCarModal(false)}
                      className="text-xs text-text-faint hover:text-foreground"
                    >
                      {tx("Close")}
                    </button>
                  </div>

                  <form onSubmit={handleAddCar} className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">{tx("Brand")}</label>
                      <input
                        type="text"
                        required
                        value={carBrand}
                        onChange={(e) => setCarBrand(e.target.value)}
                        placeholder={`${tx("e.g.")} Dacia`}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">{tx("Model")}</label>
                      <input
                        type="text"
                        required
                        value={carModel}
                        onChange={(e) => setCarModel(e.target.value)}
                        placeholder={`${tx("e.g.")} Logan`}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">{tx("Year")}</label>
                      <input
                        type="number"
                        min="2000"
                        max={new Date().getFullYear() + 1}
                        value={carYear}
                        onChange={(e) => setCarYear(Number(e.target.value))}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">
                        {tx("Plate")} <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={carPlate}
                        onChange={(e) => setCarPlate(e.target.value)}
                        placeholder={`${tx("e.g.")} 54321-A-6`}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">
                        {tx("Price per day (MAD)")}
                      </label>
                      <input
                        type="number"
                        min="50"
                        value={carPrice}
                        onChange={(e) => setCarPrice(Number(e.target.value))}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">{tx("Fuel")}</label>
                      <select
                        value={carFuel}
                        onChange={(e) => setCarFuel(e.target.value)}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      >
                        {Object.entries(FUEL_WORD).map(([code, word]) => (
                          <option key={code} value={code}>{tx(word)}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-text-muted block mb-1">{tx("Gearbox")}</label>
                      <select
                        value={carGearbox}
                        onChange={(e) => setCarGearbox(e.target.value)}
                        className="w-full bg-surface border border-hairline rounded-lg px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      >
                        {Object.entries(GEARBOX_WORD).map(([code, word]) => (
                          <option key={code} value={code}>{tx(word)}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={isAddingCar}
                        className="w-full text-xs py-2 rounded-lg justify-center"
                      >
                        {isAddingCar ? tx("Saving…") : tx("Save car")}
                      </Button>
                    </div>
                  </form>
                </div>
              )}

              {/* Fleet List Display */}
              <div className="space-y-2">
                {carsList.map((car, idx) => (
                  <div
                    key={car.id || idx}
                    className="flex items-center justify-between p-3.5 rounded-xl bg-surface-raised border border-hairline hover:border-hairline-raised transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                        <Car className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-foreground">
                          {car.brand} {car.model}{' '}
                          <span className="text-xs text-text-muted font-normal">({car.year})</span>
                        </div>
                        <div className="text-xs text-text-muted flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                          <span dir="ltr" className="whitespace-nowrap font-mono bg-surface px-1.5 py-0.5 rounded border border-hairline">
                            {car.licensePlate}
                          </span>
                          <span>•</span>
                          <span>{tx(FUEL_WORD[car.fuelType || 'DIESEL'] ?? car.fuelType ?? '')}</span>
                          <span>•</span>
                          <span>{tx(GEARBOX_WORD[car.gearbox || 'MANUAL'] ?? car.gearbox ?? '')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-end whitespace-nowrap ps-3">
                      <span className="text-sm font-semibold text-foreground">
                        {car.pricePerDay} MAD
                      </span>
                      <span className="text-[11px] text-text-muted block">{tx("per day")}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── STEP 4: REVIEW & LAUNCH ── */}
          {currentStep === 4 && (
            <div className="space-y-6">
              <div>
                <span className="eyebrow text-primary">{tx("Step")} 4/4</span>
                <h2 className="font-display text-2xl font-semibold text-foreground mt-1 tracking-tight">
                  {tx("Check and start")}
                </h2>
                <p className="text-sm text-text-muted mt-1 leading-relaxed">
                  {tx("Is everything right? You can change it later too.")}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Agency Summary */}
                <div className="p-4 rounded-2xl bg-surface-raised border border-hairline space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-text-muted uppercase tracking-wider">
                    <Building2 className="w-4 h-4 text-primary" />
                    {tx("Your agency")}
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("Agency name")}</span>
                      <span className="font-medium text-foreground">{agencyName}</span>
                    </div>
                    {taxId && (
                      <div className="flex justify-between">
                        <span className="text-text-muted">{tx("Company number (ICE or RC)")}</span>
                        <span className="font-medium text-foreground">{taxId}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("City")}</span>
                      <span className="font-medium text-foreground">{city}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("Phone")}</span>
                      <span dir="ltr" className="font-medium text-foreground">{businessPhone}</span>
                    </div>
                  </div>
                </div>

                {/* Financial Summary */}
                <div className="p-4 rounded-2xl bg-surface-raised border border-hairline space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-text-muted uppercase tracking-wider">
                    <Coins className="w-4 h-4 text-primary" />
                    {tx("Money")}
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("Currency")}</span>
                      <span className="font-medium text-foreground">MAD</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("Usual deposit")}</span>
                      <span className="font-medium text-foreground">{defaultDeposit} MAD</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("VAT")}</span>
                      <span className="font-medium text-foreground">{tx("20%, already in the price")}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted">{tx("Time zone")}</span>
                      <span className="font-medium text-foreground">Africa/Casablanca</span>
                    </div>
                  </div>
                </div>

                {/* Fleet Summary */}
                <div className="md:col-span-2 p-4 rounded-2xl bg-surface-raised border border-hairline space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-text-muted uppercase tracking-wider">
                      <Car className="w-4 h-4 text-primary" />
                      {tx("Your cars")} ({carsList.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      className="text-xs text-primary hover:underline"
                    >
                      {tx("Change")}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                    {carsList.slice(0, 6).map((c, i) => (
                      <div
                        key={i}
                        className="p-2.5 rounded-lg bg-surface border border-hairline text-xs"
                      >
                        <div className="font-semibold text-foreground truncate">
                          {c.brand} {c.model}
                        </div>
                        <div className="text-text-muted flex justify-between mt-1">
                          <span dir="ltr" className="font-mono">{c.licensePlate}</span>
                          <span className="font-semibold text-foreground">{c.pricePerDay} MAD</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Ready Banner */}
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="text-xs text-emerald-300 leading-relaxed">
                  {tx("Everything is ready. Click “Open my agency” to start.")}
                </div>
              </div>
            </div>
          )}

          {/* Wizard Controls Footer */}
          <div className="mt-8 pt-6 border-t border-hairline flex items-center justify-between">
            {currentStep > 1 ? (
              <Button
                variant="outline"
                className="py-2.5 px-4 rounded-xl"
                onClick={handleBack}
                disabled={isSubmitting}
              >
                <ArrowLeft className="w-4 h-4 me-1.5 rtl:rotate-180" />
                {tx("Back")}
              </Button>
            ) : (
              <div />
            )}

            <Button
              variant="primary"
              data-next
              className="py-2.5 px-6 rounded-xl font-medium"
              onClick={handleNext}
              disabled={isSubmitting || (currentStep === 3 && carsList.length === 0)}
            >
              {isSubmitting ? (
                tx("Opening…")
              ) : currentStep === 4 ? (
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> {tx("Open my agency")}
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  {tx("Continue")} <ArrowRight className="w-4 h-4 ms-1 rtl:rotate-180" />
                </span>
              )}
            </Button>
          </div>
        </motion.div>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-xs text-text-faint border-t border-hairline">
        CarHub • {tx("Software for car rental agencies in Morocco")}
      </footer>
    </div>
  );
}
