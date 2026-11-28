import { createTheme } from "@mui/material/styles";

/**
 * Thème MUI façon shadcn/ui : neutres « zinc », vert du logo comme couleur d'action,
 * rayon 8 px, pas d'élévation, boutons sans majuscules. Mêmes valeurs que les
 * jetons CSS de pages/CommonCss.css (--primary, --border…).
 */
export const quizzyTheme = createTheme({
    palette: {
        primary: { main: "#58c078", dark: "#15803d", contrastText: "#052e16" },
        secondary: { main: "#18181b", contrastText: "#ffffff" },
        error: { main: "#dc2626" },
        success: { main: "#16a34a", contrastText: "#ffffff" },
        warning: { main: "#d97706" },
        text: { primary: "#09090b", secondary: "#71717a" },
        divider: "#e4e4e7",
        background: { default: "#e8f7ec", paper: "#ffffff" },
    },
    shape: { borderRadius: 8 },
    typography: {
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        button: { textTransform: "none", fontWeight: 500 },
    },
    components: {
        MuiButton: {
            defaultProps: { disableElevation: true },
            styleOverrides: { root: { borderRadius: 8 } },
        },
        MuiOutlinedInput: {
            styleOverrides: {
                root: { borderRadius: 8, backgroundColor: "#ffffff" },
                notchedOutline: { borderColor: "#e4e4e7" },
            },
        },
        MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
        MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: "#18181b" } } },
    },
});
