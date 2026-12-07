/** Les noms de tags arrivent en MAJUSCULES : « CINÉMA » → « Cinéma ». */
export function themeLabel(title: string): string {
    return title === title.toUpperCase() ? title.charAt(0) + title.slice(1).toLowerCase() : title;
}
