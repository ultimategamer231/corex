import { test as setup } from "@playwright/test";
import { seed } from "./helpers";

// A second fixture hotel (local Supabase): its front desk works without internet.
setup("seed the Hotel fixture for work without internet", seed);
