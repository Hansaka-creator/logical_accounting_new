/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['mysql2', 'nodemailer', 'bcryptjs'],
  poweredByHeader: false,
};
export default nextConfig;
