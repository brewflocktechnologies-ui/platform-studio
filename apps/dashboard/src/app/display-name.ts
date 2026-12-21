/** A tenant's name as a label: its first letter in capitals ("tesla" reads "Tesla"). */
export const displayName = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
