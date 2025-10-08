/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useState } from "react";
import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
  // type Auth,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  increment,
  collection,
  addDoc,
  serverTimestamp,
  setLogLevel,
  type Firestore,
  type DocumentReference,
} from "firebase/firestore";

/* -------------------- Canvas globals -------------------- */
// The Canvas runtime injects these at build/host time.
// Declare them so TypeScript is happy even if they don't exist at compile time.
declare const __app_id: string | undefined;
declare const __firebase_config: string | undefined;
declare const __initial_auth_token: string | undefined;

/* -------------------- Runtime configuration -------------------- */
const appId: string =
  typeof __app_id !== "undefined" ? __app_id : "default-app-id";
const firebaseConfig =
  typeof __firebase_config !== "undefined"
    ? JSON.parse(__firebase_config)
    : null;
const initialAuthToken: string | null =
  typeof __initial_auth_token !== "undefined" ? __initial_auth_token : null;

/* -------------------- Module-level Firebase handles -------------------- */
let dbInstance: Firestore | null = null;
// let authInstance: Auth | null = null;

/* -------------------- Types -------------------- */
type MessageType = "error" | "success" | "";

interface MessageState {
  type: MessageType;
  text: string;
}

interface FormState {
  firstName: string;
  surname: string;
  email: string;
  phone: string;
  state: string;
  localGovernment: string;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

/* =========================================================
   Component
========================================================= */
const App: React.FC = () => {
  // --- State ---
  const [signupCount, setSignupCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [message, setMessage] = useState<MessageState>({ type: "", text: "" });
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [showModal, setShowModal] = useState<boolean>(false);

  const [formState, setFormState] = useState<FormState>({
    firstName: "",
    surname: "",
    email: "",
    phone: "",
    state: "",
    localGovernment: "",
  });

  // Firestore log level
  useEffect(() => {
    // must be lowercase per SDK typing: 'debug' | 'error' | 'silent'
    setLogLevel("debug");
  }, []);

  /* -------------------- Firebase init + listeners -------------------- */
  useEffect(() => {
    if (!firebaseConfig) {
      setMessage({
        type: "error",
        text: "Database error: Firebase config missing.",
      });
      setIsLoading(false);
      return;
    }

    const app: FirebaseApp = initializeApp(firebaseConfig);
    dbInstance = getFirestore(app);
    // const authInstance = getAuth(app);

    const setupCounterListener = (db: Firestore, currentAppId: string) => {
      const counterPath = `artifacts/${currentAppId}/public/data/signups/counter`;
      const counterRef = doc(db, counterPath);

      const unsubscribe = onSnapshot(
        counterRef,
        (docSnap) => {
          const count = docSnap.exists()
            ? (docSnap.data().count as number) ?? 0
            : 0;
          setSignupCount(count);
          setIsLoading(false);
          console.log("Current sign-up count:", count);
        },
        (error) => {
          console.error("Error listening to counter:", error);
          setMessage({
            type: "error",
            text: `Real-time update error: ${error.code}`,
          });
          setIsLoading(false);
        }
      );

      return unsubscribe;
    };

    const unsubscribeAuth = onAuthStateChanged(getAuth(app), async (user) => {
      if (user) {
        setCurrentUserId(user.uid);
        setupCounterListener(dbInstance!, appId);
      } else {
        try {
          if (initialAuthToken) {
            await signInWithCustomToken(getAuth(app), initialAuthToken);
          } else {
            await signInAnonymously(getAuth(app));
          }
        } catch (error: unknown) {
          const err = error as Error;
          console.error("Firebase sign-in failed:", err);
          setMessage({
            type: "error",
            text: `Authentication failed: ${err.message}`,
          });
          setIsLoading(false);
        }
      }
    });

    return () => {
      // Only unsubscribes auth observer. (The counter listener is created after auth.)
      unsubscribeAuth();
    };
  }, []);

  /* -------------------- Form + validation -------------------- */
  const validateForm = (): boolean => {
    const errors: FormErrors = {};
    let isValid = true;

    if (!formState.firstName.trim()) {
      errors.firstName = "First Name is required.";
      isValid = false;
    }
    if (!formState.surname.trim()) {
      errors.surname = "Surname is required.";
      isValid = false;
    }
    if (!formState.email.trim()) {
      errors.email = "Email Address is required.";
      isValid = false;
    } else if (!/\S+@\S+\.\S+/.test(formState.email)) {
      errors.email = "Email Address is invalid.";
      isValid = false;
    }
    if (!formState.phone.trim()) {
      errors.phone = "Phone Number is required.";
      isValid = false;
    } else if (!/^\+?[0-9\s-]{10,}$/.test(formState.phone)) {
      errors.phone = "Phone Number is invalid (min 10 digits).";
      isValid = false;
    }
    if (!formState.state.trim()) {
      errors.state = "State is required.";
      isValid = false;
    }
    if (!formState.localGovernment.trim()) {
      errors.localGovernment = "LGA is required.";
      isValid = false;
    }

    setFormErrors(errors);
    return isValid;
  };

  const handleInputChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const { id, value } = e.target;
    setFormState((prev) => ({ ...prev, [id]: value }));
    setFormErrors((prev) => ({ ...prev, [id]: undefined }));
  };

  const closeModal = () => {
    setShowModal(false);
    setMessage({ type: "", text: "" });
    setFormState({
      firstName: "",
      surname: "",
      email: "",
      phone: "",
      state: "",
      localGovernment: "",
    });
    setFormErrors({});
  };

  const handleSignup: React.FormEventHandler<HTMLFormElement> = async (
    event
  ) => {
    event.preventDefault();

    if (!validateForm()) {
      setMessage({
        type: "error",
        text: "Please correct the errors in the form.",
      });
      return;
    }
    if (!dbInstance || !currentUserId) {
      setMessage({
        type: "error",
        text: "Database not ready. Please wait for authentication.",
      });
      return;
    }

    setIsSubmitting(true);
    setMessage({ type: "", text: "" });

    try {
      // 1) save private registration
      const userRegistrationPath = `artifacts/${appId}/users/${currentUserId}/registrations`;
      await addDoc(collection(dbInstance, userRegistrationPath), {
        ...formState,
        timestamp: serverTimestamp(),
        appId,
        userId: currentUserId,
      });

      // 2) increment public counter
      const counterPath = `artifacts/${appId}/public/data/signups/counter`;
      const counterRef: DocumentReference = doc(dbInstance, counterPath);
      try {
        await updateDoc(counterRef, { count: increment(1) });
      } catch (e: any) {
        if (e.code === "not-found") {
          await setDoc(counterRef, { count: 1 });
        } else {
          throw e;
        }
      }

      setMessage({
        type: "success",
        text: "Thank you for joining our community! Your registration has been successfully recorded.",
      });
      setShowModal(true);
    } catch (error: unknown) {
      const err = error as Error;
      console.error("Error during sign-up:", err);
      setMessage({
        type: "error",
        text: `Registration failed: ${err.message}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const getMessageClass = (): string => {
    if (!message.text || message.type === "success") return "hidden";
    const base = "p-4 rounded-lg text-sm";
    return message.type === "error"
      ? `${base} bg-red-100 text-red-700`
      : "hidden";
  };

  const submitButtonText = isSubmitting ? "Joining..." : "Join";

  /* -------------------- JSX -------------------- */
  return (
    <>
      <style>{`
        :root {
          --color-primary-green: #006d4d;
          --color-light-green: #e8f5e9;
        }
        .bg-apc-green {
          background-color: var(--color-primary-green);
        }
        .text-apc-green {
          color: var(--color-primary-green);
        }
        body {
          font-family: "Inter", sans-serif;
          background-color: var(--color-light-green);
        }
        @keyframes pulse-red {
          0%,
          100% {
            transform: scale(1);
            box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.7);
          }
          70% {
            transform: scale(1.05);
            box-shadow: 0 0 0 10px rgba(220, 38, 38, 0);
          }
        }
        .animate-pulse-counter {
          animation: pulse-red 1.5s infinite;
        }
        .logo-container {
          display: flex;
          align-items: center;
          transition: transform 0.3s ease;
        }
        .logo-container:hover .logo-svg {
          transform: rotate(5deg) scale(1.05);
        }
        .logo-svg {
          transition: transform 0.3s ease;
          transform-origin: center;
        }
        html {
          scroll-behavior: smooth;
        }
        .modal-backdrop {
          background-color: rgba(0, 0, 0, 0.75);
        }
      `}</style>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center modal-backdrop transition-opacity duration-300">
          <div className="bg-white p-8 rounded-2xl shadow-2xl max-w-sm w-full text-center transform transition-transform duration-300 scale-100 border-t-8 border-red-600">
            <div className="mb-4">
              <svg
                className="w-16 h-16 mx-auto text-red-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                ></path>
              </svg>
            </div>
            <h3 className="text-2xl font-bold text-red-600 mb-2">
              Registration Successful!
            </h3>
            <p className="text-gray-600 mb-6">
              {message.text} We will be in touch soon.
            </p>
            <button
              onClick={closeModal}
              className="w-full py-3 px-4 rounded-lg font-bold text-white bg-apc-green hover:bg-red-700 transition duration-300"
            >
              Got It!
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white shadow-md sticky top-0 z-50">
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="logo-container cursor-pointer">
            <svg
              className="logo-svg w-8 h-8 mr-2"
              viewBox="0 0 100 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect
                x="10"
                y="30"
                width="80"
                height="60"
                rx="15"
                fill="#006D4D"
              />
              <path
                d="M50 30 C 50 10, 70 10, 70 30 L 70 50 L 50 50 Z"
                fill="white"
              />
              <path d="M50 50 L 65 35 L 80 50 Z" fill="#DC2626" />
              <rect x="30" y="30" width="20" height="40" fill="#006D4D" />
            </svg>
            <div className="text-2xl font-extrabold text-apc-green tracking-tight">
              PLP
            </div>
          </div>

          <div className="space-x-4 flex items-center">
            <a
              href="#vision"
              className="text-gray-600 hover:text-apc-green font-medium"
            >
              Vision
            </a>
            <a
              href="#programs"
              className="text-gray-600 hover:text-apc-green font-medium"
            >
              Programs
            </a>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="bg-apc-green text-white py-16 sm:py-24">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <h1 className="text-5xl sm:text-7xl font-extrabold leading-tight mb-4">
            Progressive Leadership Project
          </h1>
          <p className="text-xl sm:text-2xl font-light opacity-90 mb-8">
            Building a Sustainable Future through Dedicated Service and
            Empowerment.
          </p>
          <a
            href="#signup"
            className="inline-block px-8 py-3 text-lg font-bold bg-white text-red-600 rounded-xl shadow-2xl hover:bg-gray-100 transition duration-300 transform hover:scale-105"
          >
            Join the Movement
          </a>
        </div>
      </section>

      {/* Counter */}
      <section className="py-12 bg-white shadow-inner">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <h2 className="text-3xl font-bold text-gray-800 mb-6">
            Our Growing Community
          </h2>
          <div
            id="signup-counter"
            className={`inline-block px-8 py-4 bg-red-600 text-white text-5xl sm:text-6xl font-extrabold rounded-2xl shadow-xl ${
              !isLoading && "animate-pulse-counter"
            }`}
            role="status"
            aria-live="polite"
          >
            {isLoading ? "..." : signupCount.toLocaleString()}
          </div>
          <p className="mt-4 text-xl font-medium text-gray-600">
            Committed Progressives have signed up!
          </p>
          {currentUserId && (
            <p id="auth-status" className="mt-2 text-sm text-apc-green">
              Authenticated as: {currentUserId}
            </p>
          )}
        </div>
      </section>

      {/* Vision */}
      <section id="vision" className="py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="lg:grid lg:grid-cols-2 lg:gap-16 items-center">
            <div className="mb-10 lg:mb-0">
              <div className="inline-block p-3 bg-red-600 rounded-xl mb-4">
                <svg
                  className="w-8 h-8 text-white"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M9 12l2 2 4-4m5.618-4.618a1.5 1.5 0 010 2.121L10.5 18.5l-4.5-4.5a1.5 1.5 0 012.121-2.121L10.5 14.243l3.379-3.379a1.5 1.5 0 012.121 0z"
                  ></path>
                </svg>
              </div>
              <h2 className="text-4xl font-extrabold text-red-600 mb-4">
                Our Vision
              </h2>
              <p className="text-gray-600 text-lg leading-relaxed">
                To cultivate a new generation of transformational leaders
                committed to the core tenets of progressive governance:{" "}
                <b>equity, accountability, and sustainable development</b>.
              </p>
            </div>

            <div className="bg-white p-8 rounded-2xl shadow-2xl border-l-4 border-red-600">
              <h3 className="text-2xl font-bold mb-4 text-red-600">
                Core Pillars
              </h3>
              <ul className="space-y-3 text-gray-700">
                <li className="flex items-start">
                  <span className="text-red-600 text-xl mr-3">&bull;</span>{" "}
                  Inclusive Governance
                </li>
                <li className="flex items-start">
                  <span className="text-red-600 text-xl mr-3">&bull;</span>{" "}
                  Economic Empowerment
                </li>
                <li className="flex items-start">
                  <span className="text-red-600 text-xl mr-3">&bull;</span>{" "}
                  Youth and Women Mobilization
                </li>
                <li className="flex items-start">
                  <span className="text-red-600 text-xl mr-3">&bull;</span>{" "}
                  Ethical Leadership Training
                </li>
                <li className="flex items-start">
                  <span className="text-red-600 text-xl mr-3">&bull;</span>{" "}
                  Grassroot Engagement and Community Action
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Programs */}
      <section id="programs" className="bg-apc-green py-16 sm:py-24 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-extrabold mb-10">Flagship Programs</h2>

          <div className="grid md:grid-cols-2 gap-10">
            <div className="bg-white text-gray-900 p-8 rounded-2xl shadow-2xl transition duration-300 transform hover:scale-[1.02]">
              <h3 className="text-3xl font-bold mb-3 text-red-600">
                Progressive Empowerment Program
              </h3>
              <p className="text-lg mb-4">
                A rigorous capacity-building initiative for mid-career
                professionals and grassroots mobilizers. PEP focuses on policy
                analysis, strategic communication, and ethical public service
                delivery.
              </p>
              <a
                href="#contact"
                className="text-red-600 font-semibold hover:underline"
              >
                Learn More &rarr;
              </a>
            </div>

            <div className="bg-white text-gray-900 p-8 rounded-2xl shadow-2xl transition duration-300 transform hover:scale-[1.02]">
              <h3 className="text-3xl font-bold mb-3 text-red-600">
                Progressive Leadership Summit
              </h3>
              <div className="inline-block px-4 py-1 mb-4 bg-red-600 text-white font-bold rounded-full">
                <svg
                  className="w-4 h-4 inline mr-2"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                COMING SOON
              </div>
              <p className="text-lg">
                The premier annual gathering of progressive thinkers, policy
                experts, and emerging leaders. The Summit will feature keynotes,
                workshops, and networking opportunities.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Sign Up */}
      <section id="signup" className="py-16 sm:py-24">
        <div className="max-w-xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white p-8 sm:p-10 rounded-3xl shadow-2xl border-t-8 border-red-600">
            <h2 className="text-3xl font-extrabold text-red-600 mb-6 text-center">
              sign up to join our community
            </h2>

            <form onSubmit={handleSignup} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="firstName"
                    className="block text-sm font-medium text-gray-700"
                  >
                    First Name
                  </label>
                  <input
                    type="text"
                    id="firstName"
                    value={formState.firstName}
                    onChange={handleInputChange}
                    required
                    className={`mt-1 block w-full px-4 py-2 border rounded-lg shadow-sm focus:ring-red-600 ${
                      formErrors.firstName
                        ? "border-red-500 focus:border-red-500"
                        : "border-gray-300 focus:border-red-600"
                    }`}
                  />
                  {formErrors.firstName && (
                    <p className="text-xs text-red-600 mt-1">
                      {formErrors.firstName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="surname"
                    className="block text-sm font-medium text-gray-700"
                  >
                    Surname
                  </label>
                  <input
                    type="text"
                    id="surname"
                    value={formState.surname}
                    onChange={handleInputChange}
                    required
                    className={`mt-1 block w-full px-4 py-2 border rounded-lg shadow-sm focus:ring-red-600 ${
                      formErrors.surname
                        ? "border-red-500 focus:border-red-500"
                        : "border-gray-300 focus:border-red-600"
                    }`}
                  />
                  {formErrors.surname && (
                    <p className="text-xs text-red-600 mt-1">
                      {formErrors.surname}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-gray-700"
                >
                  Email Address
                </label>
                <input
                  type="email"
                  id="email"
                  value={formState.email}
                  onChange={handleInputChange}
                  required
                  className={`mt-1 block w-full px-4 py-2 border rounded-lg shadow-sm focus:ring-red-600 ${
                    formErrors.email
                      ? "border-red-500 focus:border-red-500"
                      : "border-gray-300 focus:border-red-600"
                  }`}
                />
                {formErrors.email && (
                  <p className="text-xs text-red-600 mt-1">
                    {formErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="phone"
                  className="block text-sm font-medium text-gray-700"
                >
                  Phone Number
                </label>
                <input
                  type="tel"
                  id="phone"
                  value={formState.phone}
                  onChange={handleInputChange}
                  required
                  className={`mt-1 block w-full px-4 py-2 border rounded-lg shadow-sm focus:ring-red-600 ${
                    formErrors.phone
                      ? "border-red-500 focus:border-red-500"
                      : "border-gray-300 focus:border-red-600"
                  }`}
                />
                {formErrors.phone && (
                  <p className="text-xs text-red-600 mt-1">
                    {formErrors.phone}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="state"
                  className="block text-sm font-medium text-gray-700"
                >
                  State
                </label>
                <input
                  type="text"
                  id="state"
                  value={formState.state}
                  onChange={handleInputChange}
                  required
                  className={`mt-1 block w-full px-4 py-2 border rounded-lg shadow-sm focus:ring-red-600 ${
                    formErrors.state
                      ? "border-red-500 focus:border-red-500"
                      : "border-gray-300 focus:border-red-600"
                  }`}
                />
                {formErrors.state && (
                  <p className="text-xs text-red-600 mt-1">
                    {formErrors.state}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="localGovernment"
                  className="block text-sm font-medium text-gray-700"
                >
                  Local Government Area (LGA)
                </label>
                <input
                  type="text"
                  id="localGovernment"
                  value={formState.localGovernment}
                  onChange={handleInputChange}
                  required
                  className={`mt-1 block w-full px-4 py-2 border rounded-lg shadow-sm focus:ring-red-600 ${
                    formErrors.localGovernment
                      ? "border-red-500 focus:border-red-500"
                      : "border-gray-300 focus:border-red-600"
                  }`}
                />
                {formErrors.localGovernment && (
                  <p className="text-xs text-red-600 mt-1">
                    {formErrors.localGovernment}
                  </p>
                )}
              </div>

              <div className={getMessageClass()} role="alert">
                {message.text}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isLoading}
                className="w-full py-3 px-4 border border-transparent rounded-lg shadow-lg text-lg font-bold text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-600 transition duration-300 disabled:opacity-50"
              >
                {submitButtonText}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="contact" className="bg-gray-900 text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h3 className="text-3xl font-bold mb-4">Get In Touch</h3>
          <p className="text-gray-400 mb-6 max-w-lg mx-auto">
            We are committed to transparency and engagement. Contact us for
            partnerships, inquiries, or support.
          </p>
          <div className="flex flex-col sm:flex-row justify-center items-center space-y-3 sm:space-y-0 sm:space-x-8">
            <div className="flex items-center space-x-2">
              <svg
                className="w-6 h-6 text-apc-green"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2z"
                />
              </svg>
              <span>info@progressiveleadershipproject.ng</span>
            </div>
            <div className="flex items-center space-x-2">
              <svg
                className="w-6 h-6 text-apc-green"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"
                />
              </svg>
              <span>+234 816 450 3848</span>
            </div>
          </div>
          <p className="mt-8 text-gray-500">
            &copy; 2024 Progressive Leadership Project. All rights reserved.
          </p>
        </div>
      </footer>
    </>
  );
};

export default App;
