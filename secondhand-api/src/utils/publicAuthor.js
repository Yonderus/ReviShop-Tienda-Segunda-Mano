import { FORMER_USER_NAME, USER_STATUS } from "../constants/user.constants.js";

/**
 * ¿Su cuenta sigue en pie? Existe, no está borrada, está activa y no suspendida. Es lo que hace falta para vender
 * (como `userService.assertCanSell`) y para enseñar su nombre, su enlace y su foto.
 */
export const isActiveAccount = (user) =>
  Boolean(user?.name) && !user.deletedAt && Boolean(user.isActive) && user.status !== USER_STATUS.SUSPENDED;

/**
 * Quien escribió algo público (una valoración, una pregunta): su nombre y slug si su cuenta sigue en pie; si no
 * (suspendido, desactivado o borrado), «Usuario de Revishop» sin enlace. Nunca el email.
 */
export function publicAuthor(user) {
  return isActiveAccount(user) ? { name: user.name, slug: user.slug } : { name: FORMER_USER_NAME, slug: null };
}

/**
 * Una persona en el carrito o en un pedido o una oferta (el vendedor, el comprador): lo de `publicAuthor` más su `_id` y su
 * foto, que tampoco se enseña si la cuenta ya no está en pie.
 */
export function publicParty(user) {
  const { name, slug } = publicAuthor(user);
  return { _id: user?._id ?? null, name, slug, avatarUrl: slug ? (user.profile?.avatar?.url ?? null) : null };
}
