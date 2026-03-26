import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ConfigAppSDK } from "@contentful/app-sdk";
import ConfigScreen from "./ConfigScreen";
import { createMockConfigSdk } from "../test/mocks/mockSdk";

let mockSdk: ConfigAppSDK;

vi.mock("@contentful/react-apps-toolkit", () => ({
  useSDK: () => mockSdk,
}));

describe("ConfigScreen", () => {
  beforeEach(() => {
    mockSdk = createMockConfigSdk({
      parameters: { clockFormat: "24h", selectedFieldIds: ["store:hours"] },
      contentTypes: [
        {
          name: "Store",
          sys: { id: "store" },
          fields: [
            { id: "hours", name: "Hours", type: "Object" },
            { id: "title", name: "Title", type: "Symbol" },
          ],
        },
      ],
      editorInterfaces: {
        store: {
          controls: [],
        },
      },
    });
  });

  it("loads JSON fields and saved clock format", async () => {
    render(<ConfigScreen />);

    await waitFor(() => {
      expect(screen.getByText("Store")).toBeInTheDocument();
    });

    expect(screen.getByLabelText("Hours")).toBeChecked();
    expect(screen.getByDisplayValue("24-hour clock")).toBeInTheDocument();
  });

  it("rejects configure when no field is selected", async () => {
    mockSdk = createMockConfigSdk({
      parameters: { clockFormat: "12h", selectedFieldIds: [] },
      contentTypes: [
        {
          name: "Store",
          sys: { id: "store" },
          fields: [{ id: "hours", name: "Hours", type: "Object" }],
        },
      ],
    });

    render(<ConfigScreen />);

    await waitFor(() => {
      expect(screen.getByLabelText("Hours")).toBeInTheDocument();
    });

    const result = await (mockSdk as ConfigAppSDK & {
      __invokeConfigure: () => Promise<unknown>;
    }).__invokeConfigure();

    expect(result).toBe(false);
    expect(mockSdk.notifier.error).toHaveBeenCalled();
  });
});
